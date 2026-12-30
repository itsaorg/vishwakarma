// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { quoteArg } from "../../src/tasks/quote.js";
import type { CliContext } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { compareVersions, maxVersion } from "../../src/util/version.js";
import { fakeContext, tempTree } from "../helpers.js";

type Answer = Record<string, unknown> & { error?: { message: string } };

async function vk(args: string[], overrides: Partial<CliContext>) {
  const context = fakeContext(overrides);
  const [name = "", ...rest] = args;
  const code = await runCli([name, "--json", ...rest], context);
  return { code, data: JSON.parse(context.out()) as Answer };
}

describe("vk run", () => {
  const cwd = tempTree({
    ".vishwakarma/vk.json": { name: "a", tasks: { check: ["c"], "db:seed": ["one", "two"] } },
  });

  it("runs a task of any name, with arguments for its last command", async () => {
    const ran: string[] = [];
    const shell = (command: string) => (ran.push(command), 0);
    const args = ["run", "db:seed", "--", "--file", "a b"];
    expect((await vk(args, { cwd, shell, platform: "linux" })).code).toBe(0);
    expect(ran).toEqual(["one", "two --file 'a b'"]);
    expect((await vk(["run", "check", "--dry-run"], { cwd, shell })).data.commands).toEqual(["c"]);
    expect(ran).toHaveLength(2);
  });

  it("lists the tasks, and knows no others", async () => {
    expect((await vk(["run"], { cwd })).data.tasks).toHaveProperty(["db:seed"]);
    for (const name of ["nope", "toString"]) {
      expect((await vk(["run", name], { cwd })).data.error?.message).toMatch(/has no .* task/);
    }
    expect((await vk(["run"], {})).data.tasks).toEqual({});
  });

  it("quotes arguments so that the shell gives them back unchanged", () => {
    expect(quoteArg("--a=b/c", "win32")).toBe("--a=b/c");
    expect(quoteArg("it's", "linux")).toBe(`'it'\\''s'`);
    expect(quoteArg("a b\\", "win32")).toBe('"a b\\\\"');
    for (const arg of ["%PATH%", 'say "hi"', "a\nb"]) {
      expect(() => quoteArg(arg, "win32")).toThrow(/safely/);
    }
    const given = ["a b", "x & echo no", "c:\\dir name\\", "", "$HOME; ls", "(a|b)>c^"];
    const line = given.map((arg) => quoteArg(arg, process.platform)).join(" ");
    const script = path.join(
      tempTree({ "p.cjs": "console.log(JSON.stringify(process.argv.slice(2)))" }),
      "p.cjs",
    );
    const command = `${quoteArg(process.execPath, process.platform)} ${quoteArg(script, process.platform)} ${line}`;
    const result = spawnSync(command, { shell: true, encoding: "utf8" });
    expect(JSON.parse(result.stdout)).toEqual(given);
  });
});

describe("vk clean", () => {
  const repo = (): string => {
    const root = tempTree({
      ".gitignore": "dist/\nlink\n",
      "dist/a/b.js": "x",
      "src/a.ts": "x",
      "notes.txt": "x",
    });
    exec("git", ["init", "-q"], root);
    exec("git", ["add", "src", ".gitignore"], root);
    return root;
  };

  it("removes ignored output, also from a folder below the root", async () => {
    const cwd = repo();
    const dry = await vk(["clean", "dist", "--dry-run"], { cwd, exec });
    expect(dry.data.removed).toEqual(["dist"]);
    expect(existsSync(path.join(cwd, "dist"))).toBe(true);
    const done = await vk(["clean", "../dist"], { cwd: path.join(cwd, "src"), exec });
    expect(done.data.removed).toEqual(["dist"]);
    expect(existsSync(path.join(cwd, "dist"))).toBe(false);
    expect((await vk(["clean", "dist"], { cwd, exec })).data.removed).toEqual([]);
  });

  it("refuses anything else, and then removes nothing", async () => {
    const cwd = repo();
    const outside = tempTree({ "dist/keep": "x" });
    symlinkSync(outside, path.join(cwd, "link"), "junction");
    for (const [bad, why] of [
      [".", /not inside/],
      ["..", /not inside/],
      [outside, /not inside/],
      [".git/hooks", /\.git/],
      ["src", /tracks/],
      ["notes.txt", /gitignore/],
      ["link/dist", /link/],
    ] as const) {
      const { code, data } = await vk(["clean", "dist", bad], { cwd, exec });
      expect(code).toBe(2);
      expect(data.error?.message).toMatch(why);
    }
    expect(existsSync(path.join(cwd, "dist", "a", "b.js"))).toBe(true);
    // A link itself may go. What it leads to stays.
    expect((await vk(["clean", "link"], { cwd, exec })).code).toBe(0);
    expect(existsSync(path.join(outside, "dist", "keep"))).toBe(true);
  });

  it("works on nothing outside a Git repo", async () => {
    const cwd = tempTree();
    mkdirSync(path.join(cwd, "dist"));
    expect((await vk(["clean", "dist"], { cwd })).code).toBe(2);
  });
});

describe("versions", () => {
  it("compares them by number, with a prerelease before its release", () => {
    const sorted = ["x", "0.9.0", "1.0.0-rc.2", "1.0.0-rc.10", "1.0.0", "v1.0.1", "1.10.0"];
    expect([...sorted].reverse().sort(compareVersions)).toEqual(sorted);
    expect(compareVersions("1.0.0", "v1.0.0+build")).toBe(0);
    expect(compareVersions("x", "y")).toBe(0);
    expect(maxVersion(["1.2.0", "next", "1.10.0"])).toBe("1.10.0");
    expect(maxVersion([])).toBeNull();
  });
});
