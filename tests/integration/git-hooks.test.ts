// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempTree } from "../helpers.js";
import { commit, git, setup } from "./git-repo.js";

describe("hooks in a real repo", () => {
  it("writes hooks that block develop, keeps foreign ones, and works in Husky", async () => {
    const { root, vk } = setup("local", { hooks: { "pre-commit": ["lint"] } });
    const hooks = path.join(root, ".git", "hooks");
    writeFileSync(path.join(hooks, "pre-push"), "#!/bin/sh\nmine\n");
    expect((await vk(["hook", "install"])).data.error?.message).toMatch(/--yes/);
    const { data } = await vk(["hook", "install", "--yes"]);
    expect(data.hooks).toMatchObject([{ status: "installed" }, { status: "kept" }]);
    expect(readFileSync(path.join(hooks, "pre-push"), "utf8")).toContain("mine");
    expect(readFileSync(path.join(hooks, "pre-commit"), "utf8")).toContain(
      "vk hook run pre-commit",
    );
    const again = await vk(["hook", "install", "--yes"]);
    expect(again.data.hooks).toMatchObject([{ status: "unchanged" }, { status: "kept" }]);

    const husky = setup("local");
    writeFileSync(
      path.join(husky.root, "package.json"),
      JSON.stringify({ devDependencies: { husky: "9" } }),
    );
    mkdirSync(path.join(husky.root, ".husky"));
    writeFileSync(path.join(husky.root, ".husky/pre-commit"), "#!/bin/sh\nnpm test\nexit 0\n");
    await husky.vk(["hook", "install", "--yes"]);
    expect(readFileSync(path.join(husky.root, ".husky/pre-commit"), "utf8")).toBe(
      "#!/bin/sh\nnpx --no -- vk hook run pre-commit || exit $?\nnpm test\nexit 0\n",
    );
  });

  it("refuses a hooks folder that other repos may share", async () => {
    const { root, vk } = setup("local");
    git(root, "config", "core.hooksPath", "/shared");
    expect((await vk(["hook", "install", "--dry-run"])).data.error?.message).toMatch(/hooksPath/);
    const outside = await vk(["hook", "install", "--dry-run"], tempTree());
    expect(outside.data.error?.message).toMatch(/not a Git repo/);
  });

  it("guards commits, but not merges, first commits or other branches", async () => {
    const { root, vk } = setup("local", { hooks: { "pre-commit": ["lint"] } });
    const ran: string[] = [];
    const shell = (command: string): number => ran.push(command) && 0;
    const run = (cwd = root) => vk(["hook", "run", "pre-commit"], cwd, { shell });
    expect(await run()).toMatchObject({ code: 2 });
    expect(ran).toEqual([]);
    writeFileSync(path.join(root, ".git", "MERGE_HEAD"), git(root, "rev-parse", "HEAD"));
    expect((await run()).code).toBe(0);
    rmSync(path.join(root, ".git", "MERGE_HEAD"));
    const empty = tempTree();
    git(empty, "init", "-q");
    expect((await run(empty)).code).toBe(0);
    git(root, "switch", "-q", "-c", "feature/x");
    expect((await run()).code).toBe(0);
    expect(ran).toEqual(["lint", "lint"]);
    expect((await vk(["hook", "run", "post-merge"])).code).toBe(1);
  });

  it("gives the message file to every commit-msg command, and installs that hook on request", async () => {
    const { root, vk } = setup("local", { hooks: { "commit-msg": ["lint --edit", "spell"] } });
    const ran: string[] = [];
    const shell = (command: string): number => ran.push(command) && 0;
    const run = (...file: string[]) => vk(["hook", "run", "commit-msg", ...file], root, { shell });
    expect((await run(".git/COMMIT_EDITMSG")).code).toBe(0);
    expect(ran).toHaveLength(2);
    expect(ran[0]).toMatch(/^lint --edit .*COMMIT_EDITMSG/);
    expect(ran[1]).toMatch(/^spell .*COMMIT_EDITMSG/);
    expect((await run()).data.error?.message).toMatch(/Pass the file/);
    await vk(["hook", "install", "--yes"]);
    expect(readFileSync(path.join(root, ".git/hooks/commit-msg"), "utf8")).toContain(
      'vk hook run commit-msg "$1"',
    );
    const plain = setup("local");
    expect((await plain.vk(["hook", "install", "--yes"])).data.hooks).toHaveLength(2);
    expect((await plain.vk(["hook", "run", "commit-msg"])).code).toBe(0);
  });

  it("runs no check for a deletion, or for a tag on a commit of main", async () => {
    const { root, vk } = setup("remote", { hooks: { "pre-push": ["check"] } });
    const ran: string[] = [];
    const main = git(root, "rev-parse", "main");
    commit(root, "b");
    const own = git(root, "rev-parse", "HEAD");
    const zero = "0".repeat(40);
    const push = async (...lines: string[]): Promise<number> => {
      ran.length = 0;
      const shell = (command: string): number => ran.push(command) && 0;
      const stdin = (): string => `${lines.join("\n")}\n`;
      expect((await vk(["hook", "run", "pre-push"], root, { shell, stdin })).code).toBe(0);
      return ran.length;
    };
    const gone = `(delete) ${zero} refs/heads/feature/x ${main}`;
    expect(await push(gone)).toBe(0);
    expect(await push(gone, `refs/tags/v1 ${main} refs/tags/v1 ${zero}`)).toBe(0);
    expect(await push(`refs/tags/v1 ${own} refs/tags/v1 ${zero}`)).toBe(1);
    expect(await push(gone, `x ${own} refs/heads/feature/y ${zero}`)).toBe(1);
    expect(await push("")).toBe(1);
  });

  it("does not repeat at the push what passed for the same files at the commit", async () => {
    const { root, vk } = setup("remote", {
      hooks: { "pre-commit": ["lint", "check"], "pre-push": ["check", "smoke"] },
    });
    git(root, "switch", "-q", "-c", "feature/x");
    const ran: string[] = [];
    const run = async (hook: string, code = 0): Promise<string[]> => {
      ran.length = 0;
      const shell = (command: string): number => (ran.push(command) ? code : 1);
      const head = git(root, "rev-parse", "HEAD");
      const stdin = (): string => `x ${head} refs/heads/feature/x ${"0".repeat(40)}\n`;
      await vk(["hook", "run", hook], root, { shell, stdin });
      return [...ran];
    };
    const change = (name: string): void => {
      writeFileSync(path.join(root, name), name);
    };
    change("a");
    git(root, "add", "a");
    expect(await run("pre-commit")).toEqual(["lint", "check"]);
    git(root, "commit", "-q", "--no-verify", "-m", "a");
    expect(await run("pre-push")).toEqual(["smoke"]);
    git(root, "commit", "-q", "--no-verify", "--amend", "-m", "another message");
    expect(await run("pre-push")).toEqual(["smoke"]);

    // The same files in another commit and another worktree, as when a release goes back.
    const other = path.join(root, "..", "other");
    git(root, "worktree", "add", "-q", "--detach", other, "develop");
    git(other, "merge", "-q", "--no-ff", "-m", "merge", "feature/x");
    cpSync(path.join(root, ".vishwakarma"), path.join(other, ".vishwakarma"), { recursive: true });
    ran.length = 0;
    const merged = git(other, "rev-parse", "HEAD");
    await vk(["hook", "run", "pre-push"], other, {
      shell: (command) => ran.push(command) && 0,
      stdin: () => `x ${merged} refs/heads/feature/y ${"0".repeat(40)}\n`,
    });
    expect(ran).toEqual(["smoke"]);

    // These files were never checked.
    change("b");
    git(root, "add", "b");
    git(root, "commit", "-q", "--no-verify", "-m", "b");
    expect(await run("pre-push")).toEqual(["check", "smoke"]);

    // A file beside the commit may be why the check passed.
    change("c");
    git(root, "add", "c");
    change("d");
    await run("pre-commit");
    git(root, "commit", "-q", "--no-verify", "-m", "c");
    expect(await run("pre-push")).toEqual(["check", "smoke"]);

    // A failed check proves nothing, and neither does a broken file.
    git(root, "add", "d");
    await run("pre-commit", 1);
    git(root, "commit", "-q", "--no-verify", "-m", "d");
    expect(await run("pre-push")).toEqual(["check", "smoke"]);
    await run("pre-commit");
    expect(await run("pre-push")).toEqual(["smoke"]);
    writeFileSync(path.join(root, ".git", "vk-checked.json"), "{");
    expect(await run("pre-push")).toEqual(["check", "smoke"]);
  });

  it("guards pushes that change or delete a protected branch", async () => {
    const { vk } = setup("local");
    const [a, zero] = ["1".repeat(40), "0".repeat(40)];
    const push = async (line: string, env = {}) =>
      (
        await vk(["hook", "run", "pre-push"], undefined, {
          stdin: () => `refs/tags/v1 ${a} refs/tags/v1 ${zero}\n${line}\n`,
          env: { ...process.env, ...env },
        })
      ).code;
    expect(await push(`refs/heads/x ${a} refs/heads/main ${a}`)).toBe(2);
    expect(await push(`(delete) ${zero} refs/heads/develop ${a}`)).toBe(2);
    expect(await push(`refs/heads/main ${a} refs/heads/main ${zero}`)).toBe(0);
    expect(await push(`refs/heads/x ${a} refs/heads/feature/x ${a}`)).toBe(0);
    expect(await push(`x ${a} refs/heads/develop ${a}`, { VK_GIT_FLOW: a })).toBe(0);
    const other = `x ${"2".repeat(40)} refs/heads/develop ${a}`;
    expect(await push(other, { VK_GIT_FLOW: a })).toBe(2);
    expect(await push(`(delete) ${zero} refs/heads/develop ${a}`, { VK_GIT_FLOW: a })).toBe(2);
  });
});
