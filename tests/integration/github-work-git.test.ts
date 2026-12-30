// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CliContext } from "../../src/types/index.js";
import { branches, commit, git, setup, type Setup } from "./git-repo.js";
import { serve } from "./serve-pull.js";

describe("gh:pr:review:merge", () => {
  const args = ["gh:pr:review:merge", "1", "--body-file", ".git/review.md", "--yes"];
  async function ready(): Promise<Setup> {
    const repo = setup("github");
    const { root } = repo;
    writeFileSync(path.join(root, ".git", "review.md"), "Looks good\n");
    await repo.vk(["gf:feature:start", "one"]);
    commit(root, "b");
    git(root, "push", "-q", "origin", "HEAD");
    serve(repo, "feature/one", "develop", { reviewDecision: null });
    return repo;
  }

  it("reviews, merges and cleans up, also without a local branch", async () => {
    const { root, gh, calls, vk } = await ready();
    git(root, "switch", "-q", "develop");
    git(root, "branch", "-D", "feature/one");
    gh["pr review"] = { code: 0 };
    expect((await vk([...args, "--dry-run"])).data.plan).toHaveLength(3);
    expect(calls.some(({ args: list }) => list[1] === "review")).toBe(false);
    const { data } = await vk(args);
    expect(data).toMatchObject({ review: "approved", branch: "feature/one", tag: null });
    expect(calls.find(({ args: list }) => list[1] === "review")?.input).toBe("Looks good\n");
    expect(branches(root)).toEqual(["develop", "main"]);
    expect(git(root, "ls-files")).toContain("b");
  });

  it("comments on your own pull request, and stops when the review fails", async () => {
    const repo = await ready();
    const { gh, calls, vk } = repo;
    let tries = 0;
    let answer = { code: 0, stderr: "" };
    Object.defineProperty(gh, "pr review", {
      get: () =>
        tries++ === 0 ? { code: 1, stderr: "Can not approve your own pull request" } : answer,
    });
    expect((await vk([...args, "--no-merge"])).data.review).toBe("commented");
    expect(calls.at(-1)?.args).toContain("--comment");
    answer = { code: 0, stderr: "" };
    serve(repo, "feature/one", "develop", { reviewDecision: "CHANGES_REQUESTED" });
    expect((await vk(args)).data.error?.message).toMatch(/asks for changes/);
    answer = { code: 1, stderr: "offline" };
    expect((await vk(args)).data.error?.message).toMatch(/not posted: offline/);
  });

  it("does not review what cannot be merged", async () => {
    const repo = await ready();
    const cases: [string, object, RegExp][] = [
      ["feature/one", { statusCheckRollup: [{ state: "FAILURE" }] }, /failed/],
      ["feature/one", { state: "CLOSED" }, /closed, not open/],
      ["feature/one", { isCrossRepository: true }, /not a Git Flow branch/],
      ["feature/one", { headRefName: "other" }, /not a Git Flow branch/],
      ["feature/one", { headRefName: "release/1.0.0" }, /goes to develop, not to main/],
    ];
    for (const [branch, over, why] of cases) {
      serve(repo, branch, "develop", over);
      expect((await repo.vk(args)).data.error?.message).toMatch(why);
    }
    expect(repo.calls.some(({ args: list }) => list[1] === "review")).toBe(false);
  });
});

describe("gh:repo:create", () => {
  const args = ["gh:repo:create", "acme/app", "--private"];

  it("creates, pushes and sets the merge rules", async () => {
    const { root, gh, calls, vk } = setup("local");
    gh["api repos/acme/app"] = { stderr: "gh: Not Found (HTTP 404)" };
    gh["repo create"] = { code: 0 };
    gh["config get"] = { code: 0, stdout: "https\n" };
    gh["api --method"] = { code: 0 };
    const pushed: string[][] = [];
    const extra: Partial<CliContext> = { run: (command) => (pushed.push(command), 0) };
    expect((await vk([...args, "--dry-run"])).data.plan).toHaveLength(3);
    expect((await vk(args, root, extra)).data.error?.message).toMatch(/--yes/);
    expect((await vk([...args, "--yes"], root, extra)).code).toBe(0);
    expect(git(root, "remote", "get-url", "origin")).toBe("https://github.com/acme/app.git");
    expect(pushed[0]?.slice(-3)).toEqual(["origin", "main", "develop"]);
    expect(JSON.parse(calls.at(-1)?.input ?? "")).toMatchObject({
      default_branch: "main",
      allow_squash_merge: false,
    });
  });

  it("reads the name from package.json, and uses a repo that is there", async () => {
    const { root, gh, vk } = setup("local");
    mkdirSync(root, { recursive: true });
    const repository = { type: "git", url: "git+https://github.com/acme/app.git" };
    writeFileSync(path.join(root, "package.json"), JSON.stringify({ repository }));
    gh["api repos/acme/app"] = { code: 0, stdout: "private\n" };
    const { data } = await vk(["gh:repo:create", "--private", "--dry-run"]);
    expect(data).toMatchObject({ name: "acme/app" });
    expect((data.plan as string[])[0]).toBe("use the private repo acme/app");
  });

  it("refuses a wrong place", async () => {
    const { root, gh, vk } = setup("local");
    const say = async (list: string[]) => (await vk(list)).data.error?.message;
    expect(await say(["gh:repo:create", "acme/app"])).toMatch(/either --public or --private/);
    expect(await say(["gh:repo:create", "--public"])).toMatch(/owner\/name/);
    expect(await say(args)).toMatch(/could not look for/);
    gh["api repos/acme/app"] = { code: 0, stdout: "public\n" };
    expect(await say(args)).toMatch(/already exists and is public/);
    git(root, "remote", "add", "origin", "https://github.com/else/where.git");
    expect(await say(args)).toMatch(/origin already leads/);
    git(root, "remote", "remove", "origin");
    git(root, "switch", "-q", "main");
    git(root, "branch", "-D", "develop");
    expect(await say(args)).toMatch(/no local branch develop/);
  });
});
