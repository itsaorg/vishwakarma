// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempTree } from "../helpers.js";
import { branches, commit, git, setup, type Setup } from "./git-repo.js";

describe("finish on GitHub", () => {
  /** Merges a branch on origin the way GitHub does. */
  const mergeOnGithub = ({ origin, gh }: Setup, branch: string, target: string): void => {
    const clone = path.join(tempTree(), "clone");
    git(path.dirname(clone), "clone", "-q", "-b", target, origin ?? "", clone);
    git(clone, "merge", "-q", "--no-ff", "-m", "Merge pull request #1", `origin/${branch}`);
    git(clone, "push", "-q", "origin", target);
    const pull = {
      url: "https://x/1",
      state: "MERGED",
      headRefOid: git(clone, "rev-parse", `origin/${branch}`),
      mergeCommit: { oid: git(clone, "rev-parse", "HEAD") },
    };
    gh["pr list"] = { code: 0, stdout: JSON.stringify([pull]) };
  };

  it("cleans up only after the pull request is merged", async () => {
    const repo = setup("github");
    const { root, origin, gh, vk } = repo;
    const folder = (await vk(["gf:feature:start", "one", "--worktree"])).data.path as string;
    commit(folder, "b");
    gh["pr list"] = { code: 0, stdout: "[]" };
    gh["pr create"] = { code: 0, stdout: "https://x/1" };
    await vk(["gf:feature:publish"], folder);
    const early = await vk(["gf:feature:finish", "one", "--yes"]);
    expect(early).toMatchObject({ code: 2 });
    mergeOnGithub(repo, "feature/one", "develop");
    commit(folder, "c");
    const extra = await vk(["gf:feature:finish", "one", "--yes"]);
    expect(extra.data.error?.message).toMatch(/commits that were not merged/);
    git(folder, "reset", "-q", "--hard", "HEAD~1");
    expect((await vk(["gf:feature:finish", "one", "--yes"])).data.warnings).toEqual([]);
    expect(existsSync(folder)).toBe(false);
    expect(branches(origin ?? "")).toEqual(["develop", "main"]);
    expect(git(root, "rev-parse", "develop")).toBe(git(origin ?? "", "rev-parse", "develop"));
  });

  it("tags the merge commit of a release and merges it back", async () => {
    const repo = setup("github");
    const { root, origin, gh, vk } = repo;
    await vk(["gf:release:start", "1.0.0"]);
    commit(root, "CHANGELOG");
    gh["pr list"] = { code: 0, stdout: "[]" };
    gh["pr create"] = { code: 0, stdout: "https://x/1" };
    await vk(["gf:release:publish"]);
    mergeOnGithub(repo, "release/1.0.0", "main");
    commit(root, "x");
    git(root, "reset", "-q", "--hard", "HEAD~1");
    expect((await vk(["gf:release:finish", "--yes"])).code).toBe(0);
    const remote = origin ?? "";
    expect(git(remote, "rev-parse", "v1.0.0^{commit}")).toBe(git(remote, "rev-parse", "main"));
    expect(git(remote, "merge-base", "--is-ancestor", "main", "develop")).toBe("");
    expect(git(root, "rev-parse", "develop")).toBe(git(remote, "rev-parse", "develop"));
  });

  it("opens a pull request for the way back when origin takes no push to develop", async () => {
    const repo = setup("github");
    const { root, origin, gh, vk } = repo;
    await vk(["gf:release:start", "1.0.0"]);
    commit(root, "CHANGELOG");
    gh["pr list"] = { code: 0, stdout: "[]" };
    gh["pr create"] = { code: 0, stdout: "https://x/1" };
    await vk(["gf:release:publish"]);
    mergeOnGithub(repo, "release/1.0.0", "main");
    const hook = path.join(origin ?? "", "hooks", "update");
    writeFileSync(hook, '#!/bin/sh\n[ "$1" != refs/heads/develop ]\n', { mode: 0o755 });
    const merged = gh["pr list"];
    const back = (conclusion: string): string =>
      JSON.stringify({
        ...{ number: 2, title: "back", url: "https://x/2", state: "OPEN", isDraft: false },
        ...{ headRefName: "main", headRefOid: git(origin ?? "", "rev-parse", "main") },
        ...{ baseRefName: "develop", mergeStateStatus: "CLEAN", reviewDecision: null },
        ...{ author: null, statusCheckRollup: [{ status: "COMPLETED", conclusion }] },
      });
    let isOpen = false;
    gh["pr list"] = (args) =>
      args.includes("main") && args.includes("develop")
        ? { code: 0, stdout: isOpen ? `[${back("FAILURE")}]` : "[]" }
        : merged;
    gh["pr create"] = () => ((isOpen = true), { code: 0, stdout: "https://x/2" });
    gh["pr view"] = { code: 0, stdout: back("FAILURE") };
    const red = await vk(["gf:release:finish", "--yes"]);
    expect(red.data.error?.message).toMatch(/x\/2 has a check that failed/);
    expect(branches(root)).toContain("release/1.0.0");

    gh["pr create"] = { code: 1 };
    gh["pr view"] = { code: 0, stdout: back("SUCCESS") };
    gh["pr merge"] = () => {
      writeFileSync(hook, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      git(origin ?? "", "update-ref", "refs/heads/develop", "main");
      return { code: 0 };
    };
    expect((await vk(["gf:release:finish", "--yes"])).data).toMatchObject({ warnings: [] });
    expect(branches(root)).toEqual(["develop", "main"]);
    expect(git(root, "rev-parse", "develop")).toBe(git(origin ?? "", "rev-parse", "main"));
  });
});
