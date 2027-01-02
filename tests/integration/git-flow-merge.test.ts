// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commit, git, setup } from "./git-repo.js";
import { reply, serve, URL } from "./serve-pull.js";

describe("merge by pull request", () => {
  it("refuses what is not ready", async () => {
    const repo = setup("github");
    const { root, vk } = repo;
    await vk(["gf:feature:start", "one"]);
    commit(root, "b");
    git(root, "push", "-q", "origin", "HEAD");
    const finish = ["gf:feature:finish", "--merge", "--yes"];
    const cases: [object, RegExp][] = [
      [{ isDraft: true }, /draft/],
      [{ statusCheckRollup: [{ status: "IN_PROGRESS" }] }, /still has checks/],
      [{ statusCheckRollup: [{ state: "SUCCESS" }, { state: "FAILURE" }] }, /failed/],
      [{ reviewDecision: "" }, /--allow-unapproved/],
    ];
    for (const [over, why] of cases) {
      serve(repo, "feature/one", "develop", over);
      expect((await vk(finish)).data.error?.message).toMatch(why);
    }
    mkdirSync(path.join(root, ".github", "workflows"), { recursive: true });
    serve(repo, "feature/one", "develop", { statusCheckRollup: [], reviewDecision: null });
    expect((await vk(finish)).data.error?.message).toMatch(/--allow-no-checks/);
    commit(root, "c");
    expect((await vk(finish)).data.error?.message).toMatch(/not on origin/);
    git(root, "reset", "-q", "--hard", "HEAD~1");
    expect((await vk(["gf:feature:finish", "--yes"])).code).toBe(2);
    const forced = [...finish, "--allow-no-checks", "--allow-unapproved", "--admin"];
    expect((await vk(forced)).code).toBe(0);
    expect(repo.calls.find(({ args }) => args[1] === "merge")?.args).toContain("--admin");
  });
  it("merges main back into develop with a pull request", async () => {
    const repo = setup("github");
    const { root, origin, gh, calls, vk } = repo;
    const args = ["gf:release:backmerge", "--yes"];
    expect((await vk(args)).data).toMatchObject({ url: null });
    git(root, "switch", "-q", "main");
    commit(root, "release");
    git(root, "push", "-q", "origin", "main");
    gh["pr list"] = reply([]);
    expect((await vk([...args, "--dry-run"])).data.plan).toHaveLength(3);
    expect((await vk(["gf:release:backmerge"])).data.error?.message).toMatch(/--yes/);
    gh["pr create"] = { code: 0, stdout: `${URL}\n` };
    expect((await vk([...args, "--no-merge"])).data).toMatchObject({ url: URL, merged: false });
    serve(repo, "main", "develop", { statusCheckRollup: [{ conclusion: "FAILURE" }] });
    gh["pr list"] = reply([]);
    expect((await vk(args)).code).toBe(2);
    serve(repo, "main", "develop", { statusCheckRollup: [] });
    gh["pr list"] = reply([]);
    const looks = calls.length;
    expect((await vk(args)).data).toMatchObject({ url: URL, merged: true });
    // It looks more than once, because the first check of a new pull request comes late.
    expect(calls.slice(looks).filter(({ args: list }) => list[1] === "view").length).toBe(6);
    expect(git(origin ?? "", "merge-base", "--is-ancestor", "main", "develop")).toBe("");
    serve(repo, "main", "develop", { statusCheckRollup: [{ status: "QUEUED" }] });
    git(root, "switch", "-q", "main");
    commit(root, "more");
    git(root, "push", "-q", "origin", "main");
    gh["pr list"] = reply([]);
    expect((await vk(args)).data.error?.message).toMatch(/did not finish/);
    expect((await setup("remote").vk(args)).data.error?.message).toMatch(/no GitHub/);
  });
});
