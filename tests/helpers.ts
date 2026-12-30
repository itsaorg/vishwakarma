// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CliContext, Exec, ExecResult } from "../src/types/index.js";

/**
 * Creates a temp folder with the given files. Objects are written as JSON.
 * `native` also expands Windows short names such as `RUNNER~1`, which Git does too.
 */
export function tempTree(files: Record<string, unknown> = {}): string {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-")));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

/** Answers commands from a table, keyed by the program and its first argument. */
export function fakeExec(answers: Record<string, Partial<ExecResult>> = {}): Exec {
  return (file, args) => ({
    code: 1,
    stdout: "",
    stderr: "",
    ...answers[`${file} ${args[0] ?? ""}`],
  });
}

/** A context that records what a command prints. */
export function fakeContext(
  overrides: Partial<CliContext> = {},
): CliContext & { out: () => string; err: () => string } {
  let out = "";
  let err = "";
  return {
    cwd: tempTree(),
    env: { PATH: "" },
    platform: process.platform,
    interactive: false,
    exec: fakeExec(),
    run: () => 0,
    shell: () => 0,
    stdin: () => "",
    fetch: () => Promise.reject(new Error("no network in tests")),
    sleep: () => Promise.resolve(),
    home: tempTree(),
    isRoot: false,
    stdout: (text) => {
      out += text;
    },
    stderr: (text) => {
      err += text;
    },
    ...overrides,
    out: () => out,
    err: () => err,
  };
}
