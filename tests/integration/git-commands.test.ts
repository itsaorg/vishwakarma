// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempTree } from "../helpers.js";
import { commit, git, setup } from "./git-repo.js";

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

  it("switches to a branch that exists", async () => {
    const { root, vk } = setup("local");
    expect((await vk(["git:switch", "nope"])).data.error?.message).toMatch(/no local branch/);
    await vk(["git:switch", "main", "--dry-run"]);
    expect(git(root, "branch", "--show-current")).toBe("develop");
    await vk(["git:switch", "main"]);
    expect(git(root, "branch", "--show-current")).toBe("main");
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
