// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { branches, commit, git, setup, mergeOnGithub } from "./git-repo.js";

describe("finish on GitHub", () => {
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
});
