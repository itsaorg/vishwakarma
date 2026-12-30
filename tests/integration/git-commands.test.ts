// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempTree } from "../helpers.js";
import { commit, git, setup, type Setup } from "./git-repo.js";

/** Adds a commit to a branch on origin, as somebody else would. */
const pushElsewhere = ({ origin }: Setup, branch: string, file: string): string => {
  const clone = path.join(tempTree(), "clone");
  git(path.dirname(clone), "clone", "-q", "-b", branch, origin ?? "", clone);
  commit(clone, file);
  git(clone, "push", "-q", "origin", branch);
  return git(clone, "rev-parse", "HEAD");
};
const write = (root: string, file: string, text: string): void => {
  writeFileSync(path.join(root, file), text);
};

describe("git commands", () => {
  it("commits what is staged, or everything with --all", async () => {
    const { root, vk } = setup("local");
    await vk(["gf:feature:start", "one"]);
    expect((await vk(["git:commit"])).data.error?.message).toMatch(/--message/);
    expect((await vk(["git:commit", "-m", "x"])).data.error?.message).toMatch(/nothing to commit/);
    write(root, "a", "changed");
    write(root, "new", "x");
    const dry = await vk(["git:commit", "--all", "-m", "x", "--dry-run"]);
    expect(dry.data.files).toEqual(["a", "new"]);
    expect(git(root, "diff", "--cached", "--name-only")).toBe("");
    git(root, "add", "a");
    expect((await vk(["git:commit", "-m", "feat: a"])).data.files).toEqual(["a"]);
    write(root, ".git/message", "feat: new\n\nThe body");
    const all = await vk(["git:commit", "--all", "--file", ".git/message"]);
    expect(all.data).toMatchObject({ files: ["new"], commit: git(root, "rev-parse", "HEAD") });
    expect(git(root, "log", "-1", "--format=%b")).toBe("The body");
    write(root, ".git/hooks/pre-commit", "#!/bin/sh\nexit 1\n");
    write(root, "a", "again");
    const refused = await vk(["git:commit", "-a", "-m", "x"], root, { run: () => 1 });
    expect(refused.data.error?.message).toMatch(/hook/);
  });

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

  it("switches to a branch that exists", async () => {
    const { root, vk } = setup("local");
    expect((await vk(["git:switch", "nope"])).data.error?.message).toMatch(/no local branch/);
    await vk(["git:switch", "main", "--dry-run"]);
    expect(git(root, "branch", "--show-current")).toBe("develop");
    await vk(["git:switch", "main"]);
    expect(git(root, "branch", "--show-current")).toBe("main");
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

  it("tags the package version on main, and asks before it pushes", async () => {
    const { root, origin, vk } = setup("remote");
    expect((await vk(["git:tag:version"])).code).toBe(2);
    git(root, "switch", "-q", "main");
    expect((await vk(["git:tag:version"])).data.error?.message).toMatch(/no version/);
    write(root, "package.json", '{ "version": "1.2.0" }');
    commit(root, "b");
    expect((await vk(["git:tag:version", "--dry-run"])).data.plan).toEqual(["create v1.2.0"]);
    expect((await vk(["git:tag:version", "--push"])).data.error?.message).toMatch(/--yes/);
    expect(git(root, "tag")).toBe("");
    expect((await vk(["git:tag:version"])).data.tag).toBe("v1.2.0");
    expect((await vk(["git:tag:version", "--push", "--yes"])).data.plan).toHaveLength(1);
    expect(git(origin ?? "", "tag")).toBe("v1.2.0");
    expect((await vk(["git:tag:version"])).data.plan).toEqual([]);
    expect((await vk(["git:tag:verify", "v1.2.0"])).code).toBe(0);
    expect((await vk(["git:tag:verify", "v1.3.0"])).data.error?.message).toMatch(/needs v1\.2\.0/);
    expect((await vk(["git:tag:verify"], root, { env: {} })).data.error?.message).toMatch(/Pass/);
    commit(root, "c");
    expect((await vk(["git:tag:version"])).data.error?.message).toMatch(/another commit/);
  });

  it("uses the commit template when there is one", async () => {
    const { root, vk } = setup("local");
    expect(await vk(["git:setup"], tempTree())).toMatchObject({
      code: 0,
      data: { template: null },
    });
    expect((await vk(["git:setup"])).data.template).toBeNull();
    const file = ".github/COMMIT_TEMPLATE/commit.txt";
    const tree = tempTree({ [file]: "x" });
    git(tree, "init", "-q");
    expect((await vk(["git:setup", "--dry-run"], tree)).data.changed).toBe(true);
    expect((await vk(["git:setup"], tree)).data.changed).toBe(true);
    expect(git(tree, "config", "commit.template")).toBe(file);
    expect((await vk(["git:setup"], tree)).data.changed).toBe(false);
    expect(existsSync(path.join(root, file))).toBe(false);
  });
});
