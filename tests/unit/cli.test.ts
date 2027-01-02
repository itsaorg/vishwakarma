// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CliError } from "../../src/cli/cli-error.js";
import { runCli } from "../../src/cli/program.js";
import { initConfig, migrateConfig } from "../../src/commands/config.js";
import { removeOldAlias } from "../../src/commands/alias.js";
import type { GlobalOptions } from "../../src/types/index.js";
import { fakeContext, fakeExec, tempTree } from "../helpers.js";

const json = (text: string): unknown => JSON.parse(text);
const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };

describe("runCli", () => {
  it("prints one JSON object on stdout and keeps warnings on stderr", async () => {
    const context = fakeContext({
      cwd: tempTree({
        ".vishwakarma/vk.json": { name: "a" },
        "package.json": { vishwakarma: { name: "b" } },
      }),
    });
    expect(await runCli(["info", "--json", "--verbose"], context)).toBe(0);
    expect(json(context.out())).toMatchObject({ ok: true, mode: "local-only" });
    expect(context.err()).toMatch(/^ℹ️ {2}vk .*\n🔎 git .*\nWarning: .*disagree/);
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
    for (const args of [[], ["--help"], ["--version"], ["-v"], ["-V"]]) {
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
    const file = path.join(cwd, ".vishwakarma", "vk.json");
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

describe("vk config migrate", () => {
  const yes = { ...options, yes: true };
  const no = () => Promise.resolve(false);
  const OLD = ".devenv/devenv.json";
  const old = `{\n    "$schema": "https://raw.githubusercontent.com/itsaorg/vishwakarma/main/schema/devenv.schema.json",\n    "name": "demo"\n}\n`;

  it("moves the file as it is, with the new schema, and keeps other files", async () => {
    const cwd = tempTree({ ".git/HEAD": "", [OLD]: old, ".devenv/own.mjs": "" });
    const context = fakeContext({ cwd });
    await expect(migrateConfig(context, options, no)).rejects.toThrow(/--yes/);
    const dry = await migrateConfig(context, { ...options, dryRun: true }, no);
    expect(dry.text).toHaveLength(3);
    const declined = await migrateConfig(fakeContext({ cwd, interactive: true }), options, no);
    expect(declined.text).toEqual(["Nothing was changed."]);
    expect(readFileSync(path.join(cwd, OLD), "utf8")).toBe(old);

    expect((await migrateConfig(context, yes, no)).data).toMatchObject({ migrated: true });
    expect(readFileSync(path.join(cwd, ".vishwakarma/vk.json"), "utf8")).toBe(
      old.replace("devenv.schema", "vk.schema"),
    );
    expect(readdirSync(path.join(cwd, ".devenv"))).toEqual(["own.mjs"]);
    expect((await migrateConfig(context, yes, no)).data).toEqual({ migrated: false });
  });

  it("moves the key of package.json, and keeps the layout of that file", async () => {
    const cwd = tempTree({ ".git/HEAD": "" });
    const manifest = path.join(cwd, "package.json");
    writeFileSync(manifest, '{\r\n\t"name": "x",\r\n\t"devenv": { "name": "demo" }\r\n}\r\n');
    expect(await runCli(["config", "migrate", "--yes"], fakeContext({ cwd }))).toBe(0);
    expect(readFileSync(manifest, "utf8")).toBe('{\r\n\t"name": "x"\r\n}\r\n');
    const file = readFileSync(path.join(cwd, ".vishwakarma/vk.json"), "utf8");
    expect(json(file)).toEqual({ name: "demo" });
  });

  it("only cleans up when the new file says the same, and removes the empty folder", async () => {
    const cwd = tempTree({ [OLD]: old, ".vishwakarma/vk.json": { name: "demo" } });
    const result = await migrateConfig(fakeContext({ cwd }), yes, no);
    expect(result.data.steps).toHaveLength(1);
    expect(existsSync(path.join(cwd, ".devenv"))).toBe(false);
  });

  it("stops when two configs differ", async () => {
    const other = { name: "other" };
    for (const tree of [
      { [OLD]: old, "package.json": { devenv: other } },
      { [OLD]: old, ".vishwakarma/vk.json": other },
    ]) {
      const cwd = tempTree(tree);
      await expect(migrateConfig(fakeContext({ cwd }), yes, no)).rejects.toThrow(/Remove/);
      expect(readFileSync(path.join(cwd, OLD), "utf8")).toBe(old);
    }
  });
});

describe("vk alias remove", () => {
  const yes = { ...options, yes: true };
  const no = () => Promise.resolve(false);
  const ours = "#!/bin/sh\n# vishwakarma devenv alias\n";

  it("removes the devenv command of vk 0.2, after a yes", async () => {
    const tree = process.platform === "win32" ? { "devenv.cmd": ours } : {};
    const bin = tempTree({ vk: "", devenv: ours, ...tree });
    const env = { PATH: bin };
    const context = fakeContext({ env });
    await expect(removeOldAlias(context, options, no)).rejects.toThrow(/--yes/);
    const declined = await removeOldAlias(fakeContext({ env, interactive: true }), options, no);
    expect(declined.text).toEqual(["Nothing was changed."]);
    const dry = await removeOldAlias(context, { ...options, dryRun: true }, no);
    expect(dry.text[0]).toMatch(/Would remove/);
    expect(existsSync(path.join(bin, "devenv"))).toBe(true);

    expect((await removeOldAlias(context, yes, no)).data.status).toBe("removed");
    expect(readdirSync(bin)).toEqual(["vk"]);
    expect((await removeOldAlias(context, yes, no)).data.status).toBe("unchanged");
  });

  it("never touches another devenv", async () => {
    const bin = tempTree({ devenv: "nix" });
    const context = fakeContext({ env: { PATH: bin } });
    expect((await removeOldAlias(context, yes, no)).data.status).toBe("unchanged");
    expect(readFileSync(path.join(bin, "devenv"), "utf8")).toBe("nix");
  });
});
