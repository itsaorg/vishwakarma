// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commit, git, setup } from "./git-repo.js";

describe("finish a hotfix", () => {
  it("gives a hotfix to an open release, and says when that needs a person", async () => {
    const { root, origin, vk } = setup("remote");
    await vk(["gf:release:start", "1.1.0"]);
    commit(root, "new");
    git(root, "push", "-q", "origin", "release/1.1.0");
    await vk(["gf:hotfix:start", "1.0.1"]);
    commit(root, "fix");
    const dry = await vk(["gf:hotfix:finish", "--dry-run"]);
    expect(dry.data.plan).toContain("merge it into release/1.1.0");
    expect((await vk(["gf:hotfix:finish", "--yes"])).data.warnings).toEqual([]);
    const remote = origin ?? "";
    expect(git(remote, "merge-base", "--is-ancestor", "v1.0.1", "release/1.1.0")).toBe("");

    await vk(["gf:hotfix:start", "1.0.2"]);
    commit(root, "new", "another new");
    writeFileSync(path.join(root, "new"), "different");
    git(root, "commit", "-qam", "different");
    const finished = await vk(["gf:hotfix:finish", "--yes"]);
    expect(finished.code).toBe(0);
    expect(finished.data.warnings).toEqual([
      "release/1.1.0 does not have v1.0.2 yet. Merge v1.0.2 into it before you publish it.",
    ]);
    expect(git(remote, "merge-base", "--is-ancestor", "v1.0.2", "develop")).toBe("");
  });
});
