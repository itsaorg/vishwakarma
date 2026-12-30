// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempTree } from "../helpers.js";
import { branches, commit, git, setup, type Setup } from "./git-repo.js";

const URL = "https://x/1";
const reply = (value: unknown) => ({ code: 0, stdout: JSON.stringify(value) });
const issue = (state: string, number = 12) =>
  reply({ number, title: "Add login", state, assignees: [{ login: "ana" }] });

/** Makes gh show one pull request, and merge it on origin when asked to. */
function serve(repo: Setup, branch: string, target: string, over: object = {}): void {
  const { gh, origin } = repo;
  const remote = origin ?? "";
  const list = (state: string, oid: string | null) =>
    reply([
      {
        url: URL,
        state,
        headRefOid: git(remote, "rev-parse", branch),
        mergeCommit: oid ? { oid } : null,
      },
    ]);
  gh["pr list"] = list("OPEN", null);
  gh["pr view"] = reply({
    number: 1,
    title: "t",
    url: URL,
    state: "OPEN",
    isDraft: false,
    headRefName: branch,
    headRefOid: git(remote, "rev-parse", branch),
    baseRefName: target,
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
    author: { login: "ana" },
    statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
    ...over,
  });
  Object.defineProperty(gh, "pr merge", {
    configurable: true,
    get: () => {
      const clone = path.join(tempTree(), "clone");
      git(path.dirname(clone), "clone", "-q", "-b", target, remote, clone);
      git(clone, "merge", "-q", "--no-ff", "-m", "Merge", `origin/${branch}`);
      git(clone, "push", "-q", "origin", target);
      gh["pr list"] = list("MERGED", git(clone, "rev-parse", "HEAD"));
      return { code: 0, stdout: "" };
    },
  });
}

describe("issues", () => {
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

  it("takes any issue or none, and forgets it with the branch", async () => {
    const { root, gh, vk } = setup("github");
    gh["issue view"] = issue("OPEN", 7);
    expect((await vk(["gf:release:start", "1.0.0", "--issue", "#7"])).data.issue).toBe(7);
    commit(root, "b");
    expect((await vk(["gf:release:publish", "--dry-run"])).data.issue).toBe(7);
    git(root, "switch", "-q", "develop");
    git(root, "branch", "-D", "release/1.0.0");
    expect(git(root, "config", "--local", "--list")).not.toMatch(/vk-issue/);
    gh["issue view"] = { code: 1 };
    expect((await vk(["gf:feature:start", "2-factor"])).code).toBe(1);
    expect((await vk(["gf:feature:start", "2-factor", "--no-issue"])).data.issue).toBeNull();
    commit(root, "c");
    expect((await vk(["gf:feature:publish", "--dry-run"])).data.issue).toBeNull();
    expect((await vk(["gf:feature:start", "x", "--issue", "no"])).code).toBe(1);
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

describe("finish --merge", () => {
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
});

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

describe("support and releases", () => {
  it("starts a support branch at a tag, and refuses an old version", async () => {
    const { root, vk } = setup("local");
    git(root, "tag", "v1.2.0", "main");
    expect((await vk(["gf:release:start", "1.2.0"])).data.error?.message).toMatch(/not above/);
    expect((await vk(["gf:release:start", "1.2.0-rc.1"])).code).toBe(2);
    expect((await vk(["gf:support:start", "1.x", "v9.0.0"])).code).toBe(1);
    const { data } = await vk(["gf:support:start", "1.x", "v1.2.0"]);
    expect(data).toMatchObject({ branch: "support/1.x", base: "v1.2.0" });
    commit(root, "b");
    const dry = await vk(["gf:support:finish", "--dry-run", "--base", "develop"]);
    expect(dry.data).toMatchObject({ target: "develop", tag: null });
    expect((await vk(["gf:support:finish", "--dry-run"])).data.target).toBe("main");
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
