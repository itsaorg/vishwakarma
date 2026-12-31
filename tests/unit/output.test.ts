// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { redact } from "../../src/output/redact.js";
import { createReporter } from "../../src/output/reporter.js";
import type { CliContext, GlobalOptions } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };
const TOKEN = `ghp_${"a".repeat(36)}`;
const repo = () =>
  tempTree({
    ".git/HEAD": "",
    ".vishwakarma/vk.json": { name: "a", tasks: { check: ["lint", "test"] } },
  });
const vk = async (args: string[], overrides: Partial<CliContext> = {}) => {
  const context = fakeContext({ cwd: repo(), terminal: true, ...overrides });
  const code = await runCli(args, context);
  return { code, out: context.out(), err: context.err().replace(/\d+\.\d s/g, "0.0 s") };
};

describe("what a person sees", () => {
  it("shows a box, each step and the result", async () => {
    const { out, err } = await vk(["check"]);
    expect(out).toBe("check passed.\n");
    expect(err).toMatch(/^╔═+╗\n║ {2}▶️ {2}check — vk [\d.]+ {2}║\n╚═+╝\n/);
    expect(err).toContain("▶️  lint\n✅ lint (exit code 0, 0.0 s)\n▶️  test\n");
    expect(err).toMatch(/┌─+┐\n│ {2}✅ check \(0\.0 s\) {2}│\n└─+┘\n$/);
  });

  it("closes the box after a failure, and names a command with its parent", async () => {
    const failed = await vk(["check"], { shell: () => 3 });
    expect(failed.code).toBe(1);
    expect(failed.err).toMatch(
      /❌ lint \(exit code 3[\s\S]*Error: lint failed[\s\S]*│ {2}❌ check/,
    );
    expect((await vk(["config", "validate"])).err).toContain("▶️  config validate — vk");
  });

  it("has no boxes or emoji without a terminal, with --json or with --quiet", async () => {
    expect((await vk(["check"], { terminal: false })).err).toBe("> lint\n> test\n");
    expect((await vk(["check", "--json"])).err).toBe("> lint\n> test\n");
    expect(await vk(["check", "--quiet"])).toEqual({ code: 0, out: "check passed.\n", err: "" });
    expect((await vk(["--help"])).err).toBe("");
  });
});

describe("the programs that vk runs", () => {
  const report = (given: Partial<GlobalOptions>, stdout: string, terminal = true) => {
    const base = fakeContext({ terminal, exec: () => ({ code: 0, stdout, stderr: "" }) });
    const { context } = createReporter(base, () => ({ ...options, ...given }));
    return { context, err: base.err };
  };

  it("shows calls to GitHub, and the rest only with --verbose", () => {
    const plain = report({}, "answer");
    plain.context.exec("git", ["status"], ".");
    plain.context.exec("gh", ["auth", "status"], ".");
    plain.context.exec("/x/gh.exe", ["issue", "view", "1"], ".");
    expect(plain.err()).toBe("▶️  gh issue view 1\n");
    const verbose = report({ verbose: true, json: true }, "one\ntwo", false);
    verbose.context.exec("git", ["status"], ".");
    expect(verbose.err()).toMatch(/^🔎 git status \(exit code 0, \d\.\d s\)\n {3}one\n {3}two\n$/);
  });

  it("cuts long output, and never shows a sign-in or a token", () => {
    const long = report({ verbose: true }, "line\n".repeat(100));
    long.context.exec("git", ["log"], ".");
    expect(long.err()).toMatch(/… and 60 more lines/);
    const secret = report({ verbose: true }, `ana@example.com ${TOKEN}`);
    secret.context.exec("gh", ["auth", "status"], ".");
    secret.context.run(["git", "push", `https://ana:${TOKEN}@github.com/a/b`], ".");
    expect(secret.err()).not.toMatch(/ana|ghp_/);
    expect(secret.err()).toContain("git push https://[hidden]@github.com/a/b");
  });

  it("says what it waits for, unless --quiet is set", () => {
    const shown = report({}, "");
    shown.context.progress?.("Waiting");
    expect(shown.err()).toBe("ℹ️  Waiting\n");
    const quiet = report({ quiet: true, verbose: true }, "");
    quiet.context.progress?.("Waiting");
    quiet.context.run(["git", "push"], ".");
    expect(quiet.err()).toBe("");
  });
});

describe("redact", () => {
  it("hides tokens and passwords, and keeps the rest", () => {
    for (const secret of [
      TOKEN,
      `npm_${"b".repeat(36)}`,
      `sk-ant-api03-${"c".repeat(40)}`,
      `xai-${"d".repeat(40)}`,
      `hf_${"e".repeat(34)}`,
      `eyJ${"f".repeat(20)}.${"g".repeat(20)}.h`,
    ]) {
      expect(redact(`a ${secret} b`)).toBe("a [hidden] b");
    }
    expect(redact("Authorization: Bearer abcdefgh123")).toBe("Authorization: Bearer [hidden]");
    expect(redact('{"password": "x y", "name": "z"}')).toBe('{"password": [hidden], "name": "z"}');
    expect(redact("//registry.npmjs.org/:_authToken=abc")).toMatch(/_authToken=\[hidden\]$/);
    expect(redact("-----BEGIN PRIVATE KEY-----\nabc")).toBe("[hidden]");
    const plain = "git@github.com:a/b.git feature/12-token-list https://github.com/a/b/pull/1";
    expect(redact(plain)).toBe(plain);
  });
});
