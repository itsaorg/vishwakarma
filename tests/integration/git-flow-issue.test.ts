// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { branches, commit, git, setup } from "./git-repo.js";
import { issue, reply, serve, URL } from "./serve-pull.js";

describe("the issue of a branch", () => {
  it("starts from an open issue, links it and closes it", async () => {
    const repo = setup("github");
    const { root, gh, calls, vk } = repo;
    gh["issue view"] = issue("CLOSED");
    expect((await vk(["gf:feature:start", "12-login"])).code).toBe(2);
    gh["issue view"] = issue("OPEN");
    gh["issue close"] = { code: 0 };
    expect((await vk(["gf:feature:start", "12-login"])).data.issue).toBe(12);
    commit(root, "b", "feat: b");
    gh["pr list"] = reply([]);
    gh["pr create"] = { code: 0, stdout: URL };
    const { data } = await vk(["gf:feature:publish", "--label", "x", "--label", "y"]);
    expect(data).toMatchObject({ title: "Add login", labels: ["x", "y"], assignees: ["ana"] });
    expect(calls.at(-1)?.input).toBe("Closes #12\n");

    writeFileSync(path.join(root, ".git", "body.md"), "# My title\n\nFixes #12\n");
    const args = ["gf:feature:publish", "--body-file", ".git/body.md", "--assignee", "bo"];
    expect((await vk(args)).data).toMatchObject({ title: "My title", assignees: ["ana", "bo"] });
    expect(calls.at(-1)?.input).toBe("# My title\n\nFixes #12\n");

    serve(repo, "feature/12-login", "develop");
    expect((await vk(["gf:feature:finish", "--merge", "--yes"])).data.warnings).toEqual([]);
    expect(calls.at(-1)?.args).toEqual(["issue", "close", "12"]);
    expect(branches(root)).toEqual(["develop", "main"]);
  });
  it("warns when the issue cannot be closed", async () => {
    const repo = setup("github");
    const { root, gh, vk } = repo;
    gh["issue view"] = issue("OPEN");
    await vk(["gf:feature:start", "12-login"]);
    commit(root, "b");
    git(root, "push", "-q", "origin", "HEAD");
    serve(repo, "feature/12-login", "develop");
    gh["issue view"] = { code: 1 };
    const { data } = await vk(["gf:feature:finish", "--merge", "--yes"]);
    expect(data.warnings).toEqual(["Issue #12 could not be closed."]);
  });
});
