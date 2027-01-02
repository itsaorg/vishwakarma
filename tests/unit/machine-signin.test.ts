// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { machineSignin } from "../../src/commands/machine-signin.js";
import type { CliContext, GlobalOptions, SignInResult } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };
const yes = { ...options, yes: true };
const SECRET = "ana@example.com gho_secret";

/** A computer with some tools, and the ones that somebody signed in to. */
function computer(tools: string[], signedIn: string[], overrides: Partial<CliContext> = {}) {
  const done = new Set(signedIn);
  const opened: string[] = [];
  const name = (file: string): string => path.basename(file, ".exe");
  const context = fakeContext({
    platform: "win32",
    interactive: true,
    env: { PATH: tempTree(Object.fromEntries(tools.map((tool) => [`${tool}.exe`, ""]))) },
    exec: (file) => ({ code: done.has(name(file)) ? 0 : 1, stdout: SECRET, stderr: SECRET }),
    run: ([file, ...args]) => {
      opened.push([name(file), ...args].join(" "));
      done.add(name(file));
      return 0;
    },
    ...overrides,
  });
  return { context, opened };
}
const never = () => Promise.reject(new Error("must not ask"));
const states = (data: Record<string, unknown>) =>
  Object.fromEntries((data.results as SignInResult[]).map(({ id, status }) => [id, status]));

describe("vk machine signin", () => {
  it("only reports with --json, and never shows the account", async () => {
    const { context, opened } = computer(["gh", "claude"], ["gh"]);
    expect(await runCli(["machine", "signin", "--yes", "--json"], context)).toBe(2);
    const data = JSON.parse(context.out()) as Record<string, unknown>;
    expect(states(data)).toEqual({
      gh: "signed-in",
      wrangler: "missing",
      doctl: "missing",
      "claude-cli": "signed-out",
      "agy-cli": "missing",
      "grok-build": "missing",
    });
    expect(opened).toEqual([]);
    expect(context.out() + context.err()).not.toMatch(/ana@|gho_/);
  });

  it("opens nothing with --check, --dry-run or without a terminal", async () => {
    const dry = { ...options, dryRun: true };
    for (const [check, given, interactive] of [
      [true, yes, true],
      [false, dry, true],
      [false, yes, false],
    ] as const) {
      const { context, opened } = computer(["gh"], [], { interactive });
      expect((await machineSignin([], { check }, context, given, never)).exitCode).toBe(2);
      expect(opened).toEqual([]);
    }
  });

  it("opens the sign-in of each tool that needs one, and checks again", async () => {
    const { context, opened } = computer(["gh", "claude", "agy"], ["gh"]);
    const asked: string[] = [];
    const confirm = (question: string) => Promise.resolve(asked.push(question) === 1);
    const { data, exitCode } = await machineSignin([], {}, context, options, confirm);
    expect(asked).toEqual(["Sign in to Claude Code now?", "Sign in to Antigravity CLI now?"]);
    expect(opened).toEqual(["claude auth login"]);
    expect(states(data)).toMatchObject({ "claude-cli": "signed-in", "agy-cli": "signed-out" });
    expect(exitCode).toBe(2);
    expect((await machineSignin([], {}, context, yes, never)).exitCode).toBe(0);
  });

  it("says so when a check cannot run, and refuses a tool without a sign-in", async () => {
    const broken = computer(["agy"], [], {
      exec: () => ({ code: null, stdout: "", stderr: "" }),
    });
    const all = await machineSignin([], {}, broken.context, yes, never);
    expect(states(all.data)).toMatchObject({ "agy-cli": "unknown" });
    expect(broken.opened).toEqual([]);
    const named = await machineSignin(["agy-cli"], {}, broken.context, yes, never);
    expect(named.text).toEqual(["❔ Antigravity CLI: agy finished its sign-in"]);
    expect(broken.opened).toEqual(["agy login"]);
    const refused = machineSignin(["node"], {}, broken.context, yes, never);
    await expect(refused).rejects.toThrow(/no sign-in for "node"/);
    expect((await machineSignin(["gh"], {}, broken.context, yes, never)).exitCode).toBe(2);
  });

  it("signs in to wrangler and doctl without printing check output", async () => {
    const checked: string[] = [];
    const done = new Set<string>();
    const opened: string[] = [];
    const name = (file: string): string => path.basename(file, ".exe");
    const context = fakeContext({
      platform: "win32",
      interactive: true,
      env: { PATH: tempTree({ "wrangler.exe": "", "doctl.exe": "" }) },
      exec: (file, args) => {
        checked.push([name(file), ...args].join(" "));
        return { code: done.has(name(file)) ? 0 : 1, stdout: SECRET, stderr: SECRET };
      },
      run: ([file, ...args]) => {
        opened.push([name(file), ...args].join(" "));
        done.add(name(file));
        return 0;
      },
    });
    const result = await machineSignin(["wrangler", "doctl"], {}, context, yes, never);
    expect(opened).toEqual(["wrangler login", "doctl auth login"]);
    expect(checked).toContain("wrangler whoami --json");
    expect(checked).toContain("doctl account get");
    expect(states(result.data)).toEqual({ wrangler: "signed-in", doctl: "signed-in" });
    expect(result.exitCode).toBe(0);
    expect(JSON.stringify(result)).not.toMatch(/ana@|gho_/);
  });
});
