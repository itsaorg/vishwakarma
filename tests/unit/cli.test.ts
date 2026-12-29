// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CliError } from "../../src/cli/cli-error.js";
import { runCli } from "../../src/cli/program.js";
import { initConfig } from "../../src/commands/config.js";
import { alias } from "../../src/commands/alias.js";
import type { GlobalOptions } from "../../src/types/index.js";
import { fakeContext, fakeExec, tempTree } from "../helpers.js";

const json = (text: string): unknown => JSON.parse(text);
const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };

describe("runCli", () => {
  it("prints one JSON object on stdout and keeps warnings on stderr", async () => {
    const context = fakeContext({
      cwd: tempTree({
        ".devenv/devenv.json": { name: "a" },
        "package.json": { devenv: { name: "b" } },
      }),
    });
    expect(await runCli(["info", "--json", "--verbose"], context)).toBe(0);
    expect(json(context.out())).toMatchObject({ ok: true, mode: "local-only" });
    expect(context.err()).toMatch(/^vk .*\nWarning: .*disagree/);
  });

  it("prints readable lines without --json", async () => {
    const exec = fakeExec({
      "git remote": { code: 0, stdout: "https://github.com/acme/app" },
      "gh api": { code: 0, stdout: "Organization" },
    });
    const context = fakeContext({ exec });
    expect(await runCli(["info"], context)).toBe(0);
    expect(context.out()).toMatch(/Mode {5}organization\nGitHub {3}acme\/app/);
  });

  it("reports an error as JSON with exit code 1", async () => {
    const context = fakeContext();
    expect(await runCli(["config", "validate", "--json"], context)).toBe(1);
    expect(json(context.out())).toMatchObject({ ok: false, error: { exitCode: 1 } });
    expect(context.err()).toMatch(/No config found/);
  });

  it("reports an unknown command once", async () => {
    const context = fakeContext();
    expect(await runCli(["nope"], context)).toBe(1);
    expect(context.err().match(/nope/g)).toHaveLength(1);
  });

  it("shows help and the version with exit code 0", async () => {
    for (const args of [[], ["--help"], ["--version"]]) {
      const context = fakeContext();
      expect(await runCli(args, context)).toBe(0);
      expect(context.out()).not.toBe("");
    }
  });

  it("prints the JSON Schema", async () => {
    const context = fakeContext();
    expect(await runCli(["config", "schema"], context)).toBe(0);
    expect(json(context.out())).toMatchObject({ type: "object" });
  });

  it("keeps exit code 2 for a policy block", () => {
    expect(new CliError("locked", 2).exitCode).toBe(2);
  });
});

describe("vk config init", () => {
  it("changes nothing with --dry-run, writes with --yes, and never replaces a config", async () => {
    const cwd = tempTree({ ".git/HEAD": "", "package.json": { name: "demo" } });
    const file = path.join(cwd, ".devenv", "devenv.json");
    expect(await runCli(["config", "init", "--dry-run"], fakeContext({ cwd }))).toBe(0);
    expect(existsSync(file)).toBe(false);

    expect(await runCli(["config", "init", "--yes", "--json"], fakeContext({ cwd }))).toBe(0);
    const written = readFileSync(file, "utf8");
    expect(json(written)).toMatchObject({ name: "demo" });

    const again = fakeContext({ cwd });
    expect(await runCli(["config", "init", "--yes", "--json"], again)).toBe(0);
    expect(json(again.out())).toMatchObject({ created: false });
    expect(readFileSync(file, "utf8")).toBe(written);
    expect(await runCli(["config", "validate"], fakeContext({ cwd }))).toBe(0);
  });

  it("asks for the name in a terminal, and refuses to guess outside one", async () => {
    const cwd = tempTree();
    const ask = () => Promise.resolve("typed");
    await expect(initConfig(fakeContext({ cwd }), options, ask)).rejects.toThrow(/--yes/);
    const result = await initConfig(fakeContext({ cwd, interactive: true }), options, ask);
    expect(result.data).toMatchObject({ created: true, config: { name: "typed" } });
  });
});

describe("vk alias", () => {
  const yes = { ...options, yes: true };
  const no = () => Promise.resolve(false);

  // A Windows path holds a colon, so a POSIX PATH can only be tested on a POSIX system.
  const platforms =
    process.platform === "win32" ? (["win32"] as const) : (["win32", "linux"] as const);

  it.each(platforms)("adds and removes devenv on %s", async (platform) => {
    const bin = tempTree({ vk: "" });
    const context = fakeContext({ platform, env: { Path: bin } });
    const expected = platform === "win32" ? ["devenv", "devenv.cmd", "devenv.ps1"] : ["devenv"];

    const dry = await alias("install", context, { ...options, dryRun: true }, no);
    expect(dry.text).toHaveLength(expected.length + 1);
    expect(readdirSync(bin)).toEqual(["vk"]);

    expect((await alias("install", context, yes, no)).data.status).toBe("installed");
    expect(readdirSync(bin).sort()).toEqual([...expected, "vk"]);
    expect((await alias("install", context, yes, no)).data.status).toBe("unchanged");

    expect((await alias("remove", context, yes, no)).data.status).toBe("removed");
    expect(readdirSync(bin)).toEqual(["vk"]);
    expect((await alias("remove", context, yes, no)).data.status).toBe("unchanged");
  });

  it("never touches another devenv", async () => {
    const bin = tempTree({ vk: "", devenv: "nix" });
    const context = fakeContext({ env: { PATH: bin } });
    const result = await alias("install", context, yes, no);
    expect(result.data.status).toBe("skipped");
    expect(result.text[0]).toMatch(/Another devenv/);
    expect((await alias("remove", context, yes, no)).data.status).toBe("unchanged");
    expect(readFileSync(path.join(bin, "devenv"), "utf8")).toBe("nix");
  });

  it("asks first, and skips when there is no global vk", async () => {
    const env = { PATH: tempTree({ vk: "" }) };
    await expect(alias("install", fakeContext({ env }), options, no)).rejects.toThrow(/--yes/);
    const declined = await alias("install", fakeContext({ env, interactive: true }), options, no);
    expect(declined.text).toEqual(["Nothing was changed."]);
    expect((await alias("install", fakeContext(), yes, no)).data.status).toBe("skipped");
  });
});
