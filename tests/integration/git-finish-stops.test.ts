// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commit, git, setup } from "./git-repo.js";

describe("finish stops", () => {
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
});
