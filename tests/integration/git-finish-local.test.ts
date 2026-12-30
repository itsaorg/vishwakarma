// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { branches, commit, git, setup } from "./git-repo.js";

describe("finish without GitHub", () => {
  it("merges with a merge commit and removes the branch and its worktree", async () => {
    const { root, vk } = setup("local");
    const folder = (await vk(["gf:feature:start", "one", "--worktree"])).data.path as string;
    commit(folder, "b");
    expect((await vk(["gf:feature:finish", "one"])).data.error?.message).toMatch(/--yes/);
    const dry = await vk(["gf:feature:finish", "one", "--dry-run"]);
    expect(dry.data.plan).toEqual(["merge into develop", "delete feature/one"]);
    expect((await vk(["gf:feature:finish", "one", "--yes"])).code).toBe(0);
    expect(existsSync(folder)).toBe(false);
    expect(branches(root)).toEqual(["develop", "main"]);
    expect(git(root, "rev-list", "--count", "--merges", "develop")).toBe("1");
    expect(existsSync(path.join(root, "b"))).toBe(true);
  });

  it("works from the linked worktree itself, and leaves the folder a person stands in", async () => {
    const { root, vk } = setup("local");
    const folder = (await vk(["gf:feature:start", "one", "--worktree"])).data.path as string;
    commit(folder, "b");
    expect((await vk(["gf:feature:finish", "--yes"], folder)).code).toBe(0);
    expect(existsSync(folder)).toBe(true);
    expect(branches(root)).toEqual(["develop", "main"]);
    expect(existsSync(path.join(root, "b"))).toBe(true);
  });

  it("leaves the folder a person reached through a link", async () => {
    const { root, vk } = setup("local");
    const folder = (await vk(["gf:feature:start", "one", "--worktree"])).data.path as string;
    commit(folder, "b");
    const link = path.join(path.dirname(root), "link");
    symlinkSync(folder, link, "junction");
    expect((await vk(["gf:feature:finish", "--yes"], link)).code).toBe(0);
    expect(existsSync(folder)).toBe(true);
  });

  it("tags a release and merges it back into develop", async () => {
    const { root, vk } = setup("local");
    commit(root, "b");
    await vk(["gf:release:start", "1.2.0"]);
    commit(root, "CHANGELOG");
    expect((await vk(["gf:release:finish", "--yes"])).data).toMatchObject({ tag: "v1.2.0" });
    expect(git(root, "rev-parse", "v1.2.0^{commit}")).toBe(git(root, "rev-parse", "main"));
    expect(git(root, "merge-base", "--is-ancestor", "v1.2.0", "develop")).toBe("");
    expect(git(root, "branch", "--show-current")).toBe("main");
  });

  it("stops on uncommitted changes, conflicts and a taken tag", async () => {
    const { root, vk } = setup("local");
    await vk(["gf:feature:start", "one"]);
    commit(root, "b");
    writeFileSync(path.join(root, "b"), "dirty");
    expect((await vk(["gf:feature:finish", "--yes"])).code).toBe(2);
    git(root, "commit", "-qam", "b");
    git(root, "switch", "-q", "develop");
    commit(root, "b", "other b");
    const tip = git(root, "rev-parse", "develop");
    const conflict = await vk(["gf:feature:finish", "one", "--yes"]);
    expect(conflict).toMatchObject({ code: 2 });
    expect(conflict.data.error?.message).toMatch(/does not merge/);
    expect(git(root, "rev-parse", "develop")).toBe(tip);
    expect(git(root, "worktree", "list").split("\n")).toHaveLength(1);
    await vk(["gf:release:start", "2.0.0"]);
    git(root, "tag", "v2.0.0");
    commit(root, "z");
    expect((await vk(["gf:release:finish", "--yes"])).data.error?.message).toMatch(
      /already exists/,
    );
    expect((await vk(["gf:feature:finish", "gone", "--yes"])).code).toBe(1);
  });

  it("pushes the merge, and deletes the branch on origin", async () => {
    const { root, origin, vk } = setup("remote");
    await vk(["gf:feature:start", "one"]);
    commit(root, "b");
    await vk(["gf:feature:publish"]);
    expect((await vk(["gf:feature:finish", "--yes"])).code).toBe(0);
    expect(branches(origin ?? "")).toEqual(["develop", "main"]);
    expect(git(origin ?? "", "rev-parse", "develop")).toBe(git(root, "rev-parse", "develop"));
    expect(process.env.VK_GIT_FLOW).toBeUndefined();
  });
});
