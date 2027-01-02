// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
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

  it("names the workflow that a tag starts", async () => {
    const { root, vk } = setup("remote");
    mkdirSync(path.join(root, ".github", "workflows"), { recursive: true });
    const workflow = path.join(root, ".github", "workflows", "release.yml");
    writeFileSync(workflow, 'on:\n  push:\n    tags:\n      - "v*"\n');
    writeFileSync(path.join(path.dirname(workflow), "ci.yml"), "on:\n  push:\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "workflows");
    git(root, "push", "-q", "origin", "develop");
    await vk(["gf:release:start", "1.0.0"]);
    expect((await vk(["gf:release:finish", "--dry-run"])).data.plan).toEqual([
      "merge into main",
      "push the tag v1.0.0, which starts release.yml",
      "merge main back into develop",
      "delete release/1.0.0 here and on origin",
    ]);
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
