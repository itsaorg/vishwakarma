// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CliContext } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { git, setup } from "./git-repo.js";

/** A repo with a package, Changesets and one feature branch. */
async function ready(kind: "local" | "remote" = "local") {
  const repo = setup(kind);
  const { root } = repo;
  const put = (file: string, text: string): void => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  put("package.json", '{ "name": "@acme/app", "version": "1.0.0" }');
  put(".gitignore", "node_modules\n");
  put(".changeset/config.json", "{}");
  put("node_modules/@changesets/cli/bin.js", "");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "init");
  await repo.vk(["gf:feature:start", "one"]);
  const ran: string[][] = [];
  const watch: Partial<CliContext> = { run: (command) => (ran.push(command.slice(2)), 0) };
  return { ...repo, put, ran, watch };
}

describe("changeset:add", () => {
  it("writes a note named after the branch", async () => {
    const { root, vk } = await ready();
    const args = [
      "changeset:add",
      "--bump",
      "minor",
      "--summary",
      "Add a login",
      "--added",
      "A form",
    ];
    expect((await vk([...args, "--dry-run"])).data.file).toBe(".changeset/feature-one.md");
    expect(existsSync(path.join(root, ".changeset/feature-one.md"))).toBe(false);
    await vk(args);
    expect(readFileSync(path.join(root, ".changeset/feature-one.md"), "utf8")).toBe(
      '---\n"@acme/app": minor\n---\n\n✨ Add a login\n\n- [✨ Added](#-added)\n\n#### ✨ Added\n\n- ✨ A form\n',
    );
    const second = await vk([...args, "--package", "a", "--package", "b"]);
    expect(second.data).toMatchObject({
      file: ".changeset/feature-one-2.md",
      packages: ["a", "b"],
    });
  });

  it("refuses a wrong branch or a half answer", async () => {
    const { root, vk, ran, watch } = await ready();
    const say = async (...args: string[]) =>
      (await vk(["changeset:add", ...args], root, watch)).data.error?.message;
    expect(await say()).toMatch(/--bump and --summary/);
    expect(await say("--summary", "x")).toMatch(/--bump with one of/);
    expect(await say("--bump", "huge", "--summary", "x")).toMatch(/patch, minor, major/);
    expect(await say("--bump", "patch")).toMatch(/either --summary or --body-file/);
    expect(await say("--bump", "patch", "--body-file", "lost.md")).toMatch(/lost\.md/);
    expect(await say("--bump", "patch", "--summary", "x")).toMatch(/too plain.*--added/);
    writeFileSync(path.join(root, ".git/note.md"), "🩹 Title\n\n- no emoji\n");
    expect(await say("--bump", "patch", "--body-file", ".git/note.md")).toMatch(/every point/);
    git(root, "switch", "-q", "develop");
    expect(await say("--bump", "patch", "--summary", "x")).toMatch(/not on develop/);
    expect(ran).toEqual([]);
    const plain = setup("local");
    await plain.vk(["gf:feature:start", "one"]);
    const none = await plain.vk(["changeset:add"]);
    expect(none.data.error?.message).toMatch(/does not use Changesets/);
  });
});

describe("changeset:status and changeset:version", () => {
  it("shows the notes, and uses them only on a release branch", async () => {
    const { root, vk, ran, watch, put } = await ready();
    expect((await vk(["changeset:status"], root, watch)).data.pending).toEqual([]);
    const pretty = '---\n"@acme/app": patch\n---\n\n🩹 Fix\n\n- 🐛 One\n';
    put(".changeset/a.md", "x");
    put(".changeset/README.md", "x");
    expect((await vk(["changeset:status"], root, watch)).data.pending).toEqual(["a.md"]);
    expect(ran).toEqual([["status", "--verbose"]]);
    const version = ["changeset:version"];
    expect((await vk(["changeset:status"], root, watch)).data.warnings).toHaveLength(1);
    ran.pop();
    expect((await vk(version, root, watch)).data.error?.message).toMatch(/release, hotfix/);
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "note");
    git(root, "switch", "-q", "-c", "release/1.1.0");
    const plain = await vk([...version, "--dry-run"], root, watch);
    expect(plain.code).toBe(2);
    expect(plain.data.error?.message).toMatch(/a\.md: the title needs an emoji.*list/);
    const allowed = await vk([...version, "--dry-run", "--allow-plain"], root, watch);
    expect(allowed.data.used).toEqual(["a.md"]);
    put(".changeset/a.md", pretty);
    git(root, "commit", "-q", "-a", "-m", "pretty");
    expect((await vk([...version, "--dry-run"], root, watch)).data.used).toEqual(["a.md"]);
    expect(ran).toHaveLength(1);
    const off = await vk(version, root, watch);
    expect(off.data.warnings).toEqual(["The branch is named 1.1.0, but the version is 1.0.0."]);
    const bump: Partial<CliContext> = {
      run: () => {
        put("package.json", '{ "name": "@acme/app", "version": "1.1.0" }');
        put("CHANGELOG.md", "# app\n\n## 1.1.0\n\n### Patch Changes\n");
        return 0;
      },
    };
    expect((await vk(version, root, bump)).data).toMatchObject({ version: "1.1.0", warnings: [] });
    expect(readFileSync(path.join(root, "CHANGELOG.md"), "utf8")).toContain("### 🩹 Patch Changes");
    expect((await vk(version, root, bump)).data.error?.message).toMatch(/uncommitted/);
    git(root, "checkout", "-q", "package.json");
    rmSync(path.join(root, "CHANGELOG.md"));
    put("package-lock.json", "{}");
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "lock");
    const seen: string[] = [];
    const linux: Partial<CliContext> = {
      platform: "linux",
      run: (command) => (seen.push(command.join(" ")), 0),
    };
    await vk(version, root, linux);
    expect(seen.at(-1)).toBe("npm install --package-lock-only --ignore-scripts");
    const lock = (version: string, range: string): string =>
      JSON.stringify(
        {
          ...{ name: "@acme/app", version, lockfileVersion: 3 },
          packages: {
            "": { name: "@acme/app", version, dependencies: { a: range } },
            "node_modules/a": { version: "1.0.0", peer: true },
            "packages/gone": { version: "1.0.0" },
          },
        },
        null,
        2,
      ) + "\n";
    put("package-lock.json", lock("0.9.0", "^1.0.0"));
    put(
      "package.json",
      '{ "name": "@acme/app", "version": "1.1.0", "dependencies": { "a": "^1.1.0" } }',
    );
    git(root, "commit", "-q", "-a", "-m", "old lock");
    seen.length = 0;
    await vk(version, root, linux);
    expect(seen.some((line) => line.startsWith("npm"))).toBe(false);
    expect(readFileSync(path.join(root, "package-lock.json"), "utf8")).toBe(
      lock("1.1.0", "^1.1.0"),
    );
    git(root, "checkout", "-q", ".");
    const failed = await vk(version, root, { run: () => 1 });
    expect(failed.data.error?.message).toMatch(/changeset version failed/);
  });
});

describe("changeset:notes", () => {
  it("prints the text of one version", async () => {
    const { root, vk, put } = await ready();
    const missing = await vk(["changeset:notes"]);
    expect(missing.data.error?.message).toMatch(/no text for 1\.0\.0/);
    put("CHANGELOG.md", "# app\n\n## 1.1.0\n\n- ✨ New\n\n## 1.0.0\n\n- 🐛 Old\n");
    expect((await vk(["changeset:notes"])).data).toMatchObject({ version: "1.0.0" });
    git(root, "checkout", "-q", "--detach");
    expect((await vk(["changeset:notes", "v1.1.0"])).data.notes).toBe("- ✨ New");
    expect((await vk(["changeset:notes", "2.0.0"])).code).toBe(1);
  });
});

describe("gf:release:start", () => {
  it("refuses old dependencies", async () => {
    const { root, vk, put } = await ready();
    put("package-lock.json", "{}");
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "lock");
    const start = ["gf:release:start", "1.1.0", "--dry-run"];
    // A fake npm that says one package is behind.
    const answer = (stdout: string): Partial<CliContext> => ({
      platform: "linux",
      exec: (file, args, cwd, input) =>
        file === "npm" ? { code: 1, stdout, stderr: "" } : exec(file, args, cwd, input),
    });
    const behind = '{"zod":{"current":"4.0.0","wanted":"4.1.0","latest":"4.1.0"}}';
    const refused = await vk(start, root, answer(behind));
    expect(refused.code).toBe(2);
    expect(refused.data.error?.message).toMatch(/zod[\s\S]*--allow-outdated/);
    expect((await vk([...start, "--allow-outdated"], root, answer(behind))).code).toBe(0);
    expect((await vk(["gf:hotfix:start", "1.0.1", "--dry-run"], root, answer(behind))).code).toBe(
      0,
    );
  });
});
