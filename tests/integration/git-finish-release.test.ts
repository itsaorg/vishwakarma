// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { branches, commit, git, setup } from "./git-repo.js";

describe("finish a release, and push", () => {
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
