// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempTree } from "../helpers.js";
import { branches, commit, git, setup } from "./git-repo.js";

describe("start", () => {
  it("starts from develop in this checkout, and hotfixes from main", async () => {
    const { root, vk } = setup("local");
    commit(root, "b");
    expect((await vk(["gf:feature:start", "one", "--dry-run"])).code).toBe(0);
    expect(branches(root)).toEqual(["develop", "main"]);
    const { data } = await vk(["gf:feature:start", "one"]);
    expect(data).toMatchObject({ branch: "feature/one", base: "develop", path: root });
    expect(git(root, "branch", "--show-current")).toBe("feature/one");
    await vk(["gf:hotfix:start", "v1.0.1"]);
    expect(git(root, "rev-parse", "hotfix/1.0.1")).toBe(git(root, "rev-parse", "main"));
  });

  it("starts from origin when the local branch is behind", async () => {
    const { root, vk } = setup("remote");
    commit(root, "b");
    git(root, "push", "-q", "origin", "develop");
    const tip = git(root, "rev-parse", "HEAD");
    git(root, "reset", "-q", "--hard", "HEAD~1");
    await vk(["gf:feature:start", "one"]);
    expect(git(root, "rev-parse", "HEAD")).toBe(tip);
  });

  it("puts a worktree outside the repo, also when started from another worktree", async () => {
    const { root, vk } = setup("local");
    const first = await vk(["gf:feature:start", "one", "--worktree"]);
    const folder = path.join(path.dirname(root), "worktrees", "app", "feature", "one");
    expect(first.data).toMatchObject({ path: folder, worktree: true });
    expect(git(folder, "branch", "--show-current")).toBe("feature/one");
    const second = await vk(["gf:feature:start", "two", "--worktree"], folder);
    expect(second.data.path).toBe(path.join(path.dirname(folder), "two"));
    expect(git(root, "branch", "--show-current")).toBe("develop");
  });

  it("leaves no branch when the worktree cannot be made, so the next try works", async () => {
    const { root, vk } = setup("local");
    const folder = path.join(path.dirname(root), "worktrees", "app", "feature", "one");
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, "mine"), "kept");
    const failed = await vk(["gf:feature:start", "one", "--worktree"]);
    expect([failed.code, failed.data.error?.message]).toEqual([
      1,
      expect.stringMatching(/already exists/),
    ]);
    expect(branches(root)).toEqual(["develop", "main"]);
    expect(readFileSync(path.join(folder, "mine"), "utf8")).toBe("kept");
    rmSync(path.join(folder, "mine"));
    expect((await vk(["gf:feature:start", "one", "--worktree"])).code).toBe(0);
    expect(git(folder, "branch", "--show-current")).toBe("feature/one");
  });

  it("uses the configured folder, and refuses one inside a repo", async () => {
    const inside = setup("local", { gitFlow: { worktrees: "./wt" } });
    const refused = await inside.vk(["gf:feature:start", "one", "--worktree"]);
    expect(refused.data.error?.message).toMatch(/inside the repo/);
    const home = tempTree();
    const custom = setup("local", { gitFlow: { worktrees: "~/wt" } });
    const { data } = await custom.vk(["gf:feature:start", "one", "--worktree"], undefined, {
      home,
    });
    expect(data.path).toBe(path.join(home, "wt", "app", "feature", "one"));
  });

  it("refuses a taken name, a bad name, a bad version and a dirty checkout", async () => {
    const { root, vk } = setup("local");
    git(root, "branch", "feature/one");
    expect((await vk(["gf:feature:start", "one"])).code).toBe(2);
    expect((await vk(["gf:feature:start", "a..b"])).code).toBe(1);
    expect((await vk(["gf:release:start", "next"])).data.error?.message).toMatch(/version/);
    writeFileSync(path.join(root, "a"), "changed");
    expect((await vk(["gf:feature:start", "two"])).code).toBe(2);
    git(root, "stash", "-q");
    git(root, "switch", "-q", "main");
    git(root, "branch", "-D", "develop");
    expect((await vk(["gf:feature:start", "two"])).data.error?.message).toMatch(/no develop/);
  });
});
