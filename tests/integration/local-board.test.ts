// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commit, git, setup } from "./git-repo.js";

/** Commits a board with one card in a folder of the repo. */
function addBoard(root: string, folder = "."): void {
  mkdirSync(path.join(root, folder, ".agents"), { recursive: true });
  const tasks = JSON.stringify({ tasks: [{ id: 1, title: "One" }] });
  writeFileSync(path.join(root, folder, ".agents/tasks.json"), tasks);
  commit(root, "board");
}
const read = (folder: string): string =>
  readFileSync(path.join(folder, ".agents/tasks.json"), "utf8");
const claim = (agent: string): string[] => ["gh:issue:claim", "1", "--agent", agent];

describe("the local board in worktrees", () => {
  it("is the one of the main checkout, so a card has one owner", async () => {
    const { root, vk } = setup("local");
    addBoard(root);
    const { data } = await vk(["gf:feature:start", "one", "--worktree"]);
    const folder = String(data.path);
    const copy = read(folder);
    expect((await vk(claim("claude"), folder)).code).toBe(0);
    expect((await vk(claim("agy"))).code).toBe(2);
    expect((await vk(claim("agy"), folder)).code).toBe(2);
    expect(read(root)).toContain('"agent": "claude"');
    expect(read(folder)).toBe(copy);
    const list = await vk(["gh:issue:list"], folder);
    expect(list.data).toMatchObject({ cards: [{ number: 1, agent: "claude" }] });
  });

  it("finds the same package of a monorepo", async () => {
    const { root, vk } = setup("local");
    mkdirSync(path.join(root, "packages/a/.vishwakarma"), { recursive: true });
    writeFileSync(path.join(root, "packages/a/.vishwakarma/vk.json"), '{ "name": "a" }');
    addBoard(root, "packages/a");
    const { data } = await vk(["gf:feature:start", "one", "--worktree"]);
    const inside = path.join(String(data.path), "packages/a");
    expect((await vk(claim("claude"), inside)).code).toBe(0);
    expect(read(path.join(root, "packages/a"))).toContain('"agent": "claude"');
  });

  it("stays in the worktree when the repo is bare", async () => {
    const { root, vk } = setup("remote");
    addBoard(root);
    const top = path.dirname(root);
    git(root, "clone", "-q", "--bare", root, path.join(top, "bare.git"));
    const folder = path.join(top, "tree");
    git(path.join(top, "bare.git"), "worktree", "add", "-q", folder, "develop");
    git(folder, "remote", "remove", "origin");
    expect((await vk(claim("claude"), folder)).code).toBe(0);
    expect(read(folder)).toContain('"agent": "claude"');
  });
});
