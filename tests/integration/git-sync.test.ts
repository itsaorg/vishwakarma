// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commit, git, pushElsewhere, setup } from "./git-repo.js";

const write = (root: string, file: string, text: string): void => {
  writeFileSync(path.join(root, file), text);
};

describe("bring branches together", () => {
  it("moves a branch forward, and never merges to do it", async () => {
    const repo = setup("remote");
    const { root, vk } = repo;
    const tip = pushElsewhere(repo, "develop", "b");
    await vk(["git:pull", "--dry-run"]);
    expect(git(root, "rev-parse", "HEAD")).not.toBe(tip);
    expect((await vk(["git:pull"])).data).toMatchObject({ branch: "develop", commit: tip });
    write(root, "a", "changed");
    expect((await vk(["git:pull"])).code).toBe(2);
    git(root, "checkout", "-q", "a");
    commit(root, "c");
    pushElsewhere(repo, "develop", "d");
    expect((await vk(["git:pull"])).data.error?.message).toMatch(/cannot move forward/);
    git(root, "switch", "-q", "--detach");
    expect((await vk(["git:pull"])).data.error?.message).toMatch(/No branch/);
  });
  it("merges the base branch into a branch of my own", async () => {
    const repo = setup("remote");
    const { root, vk } = repo;
    expect((await vk(["git:sync:base"])).code).toBe(2);
    await vk(["gf:feature:start", "one"]);
    const tip = pushElsewhere(repo, "develop", "b");
    expect((await vk(["git:sync:base", "--dry-run"])).code).toBe(0);
    expect((await vk(["git:sync:base"])).data).toMatchObject({ base: "develop" });
    expect(git(root, "merge-base", "HEAD", tip)).toBe(tip);
    write(root, "c", "mine");
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "c");
    pushElsewhere(repo, "develop", "c");
    expect((await vk(["git:sync:base"])).data.error?.message).toMatch(/conflicts/);
  });
  it("lets a branch follow origin and counts the difference", async () => {
    const repo = setup("remote");
    const { root, vk } = repo;
    git(root, "branch", "--unset-upstream", "develop");
    commit(root, "b");
    pushElsewhere(repo, "develop", "c");
    expect((await vk(["git:upstream:set"])).data).toMatchObject({ ahead: 1, behind: 1 });
    expect(git(root, "rev-parse", "--abbrev-ref", "develop@{u}")).toBe("origin/develop");
    expect((await vk(["git:upstream:set", "main", "--dry-run"])).data.branch).toBe("main");
    expect((await vk(["git:upstream:set", "nope"])).code).toBe(1);
    git(root, "branch", "mine");
    expect((await vk(["git:upstream:set", "mine"])).data.error?.message).toMatch(/no branch mine/);
  });
});
