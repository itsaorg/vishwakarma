// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commit, git, setup } from "./git-repo.js";

describe("publish", () => {
  it("pushes and opens one pull request", async () => {
    const { root, origin, gh, calls, vk } = setup("github");
    await vk(["gf:feature:start", "one"]);
    expect((await vk(["gf:feature:publish"])).code).toBe(2);
    commit(root, "b", "feat: add b");
    commit(root, "c", "fix: later");
    writeFileSync(path.join(root, ".git", "body.md"), "The body");
    expect((await vk(["gf:feature:publish", "--dry-run"])).data).toMatchObject({
      title: "feat: add b",
      target: "develop",
      url: null,
    });
    gh["pr list"] = { code: 0, stdout: "[]" };
    gh["pr create"] = { code: 0, stdout: "https://github.com/acme/app/pull/1\n" };
    const args = ["gf:feature:publish", "--body-file", ".git/body.md", "--draft"];
    expect((await vk(args)).data.url).toBe("https://github.com/acme/app/pull/1");
    expect(calls.at(-1)?.input).toBe("The body");
    expect(calls.at(-1)?.args).toContain("--draft");
    expect(git(origin ?? "", "rev-parse", "feature/one")).toBe(git(root, "rev-parse", "HEAD"));

    const open = { url: "https://x/1", state: "OPEN", headRefOid: "", mergeCommit: null };
    gh["pr list"] = { code: 0, stdout: JSON.stringify([open]) };
    const count = calls.length;
    expect((await vk(["gf:feature:publish", "one"])).data.url).toBe("https://x/1");
    expect(calls).toHaveLength(count + 1);
  });

  it("says what went wrong", async () => {
    const local = setup("local");
    expect((await local.vk(["gf:feature:publish", "x"])).data.error?.message).toMatch(/no origin/);
    expect((await local.vk(["gf:feature:publish"])).data.error?.message).toMatch(/not a feature/);
    const { root, gh, vk } = setup("github");
    expect((await vk(["gf:feature:publish", "x"])).data.error?.message).toMatch(/no local branch/);
    await vk(["gf:feature:start", "one"]);
    commit(root, "b");
    expect((await vk(["gf:feature:publish"])).data.error?.message).toMatch(/gh auth status/);
    gh["pr list"] = { code: 0, stdout: "[]" };
    expect((await vk(["gf:feature:publish"])).data.error?.message).toMatch(
      /no pull request: gh pr create failed: no/,
    );
  });

  it("only pushes when the remote is not GitHub", async () => {
    const { root, calls, vk } = setup("remote");
    await vk(["gf:bugfix:start", "one"]);
    commit(root, "b");
    expect((await vk(["gf:bugfix:publish"])).data.url).toBeNull();
    expect(calls).toEqual([]);
  });
});
