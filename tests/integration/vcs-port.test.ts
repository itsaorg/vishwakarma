// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { exec } from "../../src/util/exec.js";
import { createGit } from "../../src/vcs/git.js";
import type { VersionControl } from "../../src/vcs/version-control.js";
import { commit, setup } from "./git-repo.js";

/** Opens a repo with main and develop, and a remote. Another adapter gets a line of its own. */
const ADAPTERS: [string, () => { vcs: VersionControl; root: string }][] = [
  [
    "Git",
    () => {
      const { root } = setup("remote");
      const run = ([file, ...args]: string[], cwd: string) => exec(file ?? "", args, cwd).code;
      return { vcs: createGit({ exec, run }, root), root };
    },
  ],
];

describe.each(ADAPTERS)("the %s adapter", (_name, open) => {
  it("starts, compares, publishes and deletes a branch", () => {
    const { vcs, root } = open();
    vcs.switchToNew("feature/one", "develop");
    expect([vcs.currentBranch(), vcs.hasBranch("feature/one")]).toEqual(["feature/one", true]);
    commit(root, "b");
    expect(vcs.subjects("develop", "feature/one")).toHaveLength(1);
    expect(vcs.contains("feature/one", "develop")).toBe(true);
    expect(vcs.contains("develop", "feature/one")).toBe(false);
    expect(vcs.isOnRemote("feature/one")).toBe(false);
    vcs.publish("feature/one");
    expect([vcs.isOnRemote("feature/one"), vcs.hasRemoteBranch("feature/one")]).toEqual([
      true,
      true,
    ]);
    commit(root, "c");
    expect(vcs.distance("feature/one")).toEqual({ ahead: 1, behind: 0 });
    vcs.deleteRemoteBranch("feature/one");
    vcs.switchTo("develop");
    vcs.deleteBranch("feature/one");
    expect([vcs.isOnRemote("feature/one"), vcs.hasBranch("feature/one")]).toEqual([false, false]);
  });

  it("sees what changed", () => {
    const { vcs, root } = open();
    expect(vcs.hasChanges()).toBe(false);
    mkdirSync(path.join(root, "sub"));
    writeFileSync(path.join(root, "sub", "new"), "1");
    expect([vcs.hasChanges(), vcs.hasChanges("tracked")]).toEqual([true, false]);
    expect(vcs.changedFiles()).toEqual(["sub/new"]);
    expect(vcs.changedFilesNamed("new")).toEqual(["sub/new"]);
    expect([vcs.tracks("sub/new"), vcs.stagedFiles()]).toEqual([false, []]);
    vcs.stageAll();
    expect([vcs.tracks("sub/new"), vcs.stagedFiles()]).toEqual([true, ["sub/new"]]);
    vcs.switchToNew("feature/two", "develop");
    expect(vcs.commit({ text: "feat: two" })).toBe(true);
    expect(vcs.filesChangedIn("sub", "develop", "feature/two")).toEqual(["sub/new"]);
    expect(vcs.readFile("feature/two", "sub/new")).toBe("1");
    expect([vcs.hasFile("develop", "sub/new"), vcs.resolve("nothing")]).toEqual([false, null]);
  });

  it("keeps worktrees apart, and finds the main checkout from each", () => {
    const { vcs, root } = open();
    const folder = path.join(path.dirname(root), "linked");
    vcs.addWorktree(folder, "feature/three", "develop");
    expect(vcs.worktrees().map(({ branch }) => branch)).toContain("feature/three");
    const linked = vcs.at(folder);
    expect([linked.currentBranch(), linked.mainCheckout()]).toEqual(["feature/three", root]);
    expect(path.resolve(linked.inMainCheckout())).toBe(root);
    writeFileSync(path.join(folder, "new"), "1");
    expect(() => {
      vcs.removeWorktree(folder);
    }).toThrow();
    vcs.dropWorktree(folder);
    expect(existsSync(folder)).toBe(false);
  });

  it("tags a commit, and keeps settings", () => {
    const { vcs } = open();
    expect(vcs.tagCommit("v9.0.0")).toBeNull();
    vcs.createTag("v9.0.0", "Release", "main");
    expect(vcs.tagCommit("v9.0.0")).toBe(vcs.resolve("main"));
    expect(vcs.tags("v9")).toEqual(["v9.0.0"]);
    expect(vcs.readSetting("vk.test", "repo")).toBe("");
    vcs.saveSetting("vk.test", "yes");
    expect(vcs.readSetting("vk.test", "repo")).toBe("yes");
  });

  it("answers outside a repo too", () => {
    const { vcs, root } = open();
    const outside = vcs.at(path.dirname(root));
    expect([outside.isRepo(), outside.remoteUrl(), outside.hooksFolder()]).toEqual([
      false,
      null,
      null,
    ]);
    expect(outside.tracks("x")).toBeNull();
  });
});
