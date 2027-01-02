// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, symlinkSync } from "node:fs";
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
});
