// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { commit, git, setup } from "./git-repo.js";
import { issue } from "./serve-pull.js";

describe("any issue, or none", () => {
  it("takes any issue or none, and forgets it with the branch", async () => {
    const { root, gh, vk } = setup("github");
    gh["issue view"] = issue("OPEN", 7);
    expect((await vk(["gf:release:start", "1.0.0", "--issue", "#7"])).data.issue).toBe(7);
    commit(root, "b");
    expect((await vk(["gf:release:publish", "--dry-run"])).data.issue).toBe(7);
    git(root, "switch", "-q", "develop");
    git(root, "branch", "-D", "release/1.0.0");
    expect(git(root, "config", "--local", "--list")).not.toMatch(/vk-issue/);
    const hotfix = ["gf:hotfix:start", "1.0.1", "--dry-run"];
    expect((await vk(hotfix)).data.warnings).toEqual([
      "hotfix/1.0.1 has no issue. Name it with --issue <number>, or pass --no-issue.",
    ]);
    expect((await vk([...hotfix, "--no-issue"])).data.warnings).toEqual([]);
    gh["issue view"] = { code: 1 };
    expect((await vk(["gf:feature:start", "2-factor"])).code).toBe(1);
    expect((await vk(["gf:feature:start", "2-factor", "--no-issue"])).data.issue).toBeNull();
    commit(root, "c");
    expect((await vk(["gf:feature:publish", "--dry-run"])).data.issue).toBeNull();
    expect((await vk(["gf:feature:start", "x", "--issue", "no"])).code).toBe(1);
  });
  it("starts a support branch at a tag, and refuses an old version", async () => {
    const { root, vk } = setup("local");
    git(root, "tag", "v1.2.0", "main");
    expect((await vk(["gf:release:start", "1.2.0"])).data.error?.message).toMatch(/not above/);
    expect((await vk(["gf:release:start", "1.2.0-rc.1"])).code).toBe(2);
    expect((await vk(["gf:support:start", "1.x", "v9.0.0"])).code).toBe(1);
    const { data } = await vk(["gf:support:start", "1.x", "v1.2.0"]);
    expect(data).toMatchObject({ branch: "support/1.x", base: "v1.2.0" });
    commit(root, "b");
    const dry = await vk(["gf:support:finish", "--dry-run", "--base", "develop"]);
    expect(dry.data).toMatchObject({ target: "develop", tag: null });
    expect((await vk(["gf:support:finish", "--dry-run"])).data.target).toBe("main");
  });
});
