// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { git, setup } from "./git-repo.js";

describe("changesets", () => {
  const add = (root: string, file: string, text = "x"): void => {
    mkdirSync(path.join(root, ".changeset"), { recursive: true });
    writeFileSync(path.join(root, file), text);
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", `add ${file}`);
  };

  it("asks a change for a note, and a release to have used them", async () => {
    const { root, vk } = setup("remote");
    add(root, ".changeset/config.json", "{}");
    add(root, ".changeset/old.md");
    git(root, "push", "-q", "origin", "develop");
    await vk(["gf:feature:start", "one"]);
    add(root, ".changeset/README.md");
    const publish = ["gf:feature:publish", "--dry-run"];
    expect((await vk(publish)).data.error?.message).toMatch(/no changeset/);
    expect((await vk([...publish, "--allow-no-changeset"])).code).toBe(0);
    add(root, ".changeset/new.md");
    expect((await vk(publish)).code).toBe(0);

    await vk(["gf:release:start", "1.0.0"]);
    add(root, "package.json", '{ "version": "0.9.0" }');
    const release = ["gf:release:publish", "--dry-run"];
    expect((await vk(release)).data.error?.message).toMatch(/still has changesets/);
    git(root, "rm", "-q", ".changeset/old.md");
    git(root, "commit", "-q", "-m", "version");
    expect((await vk(release)).data.error?.message).toMatch(/version 0\.9\.0, not 1\.0\.0/);
    add(root, "package.json", '{ "version": "1.0.0" }');
    expect((await vk(release)).code).toBe(0);
  });
});
