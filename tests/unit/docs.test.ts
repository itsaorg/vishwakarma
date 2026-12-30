// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProgram } from "../../src/cli/program.js";
import { parseConfig } from "../../src/config/load.js";
import { INSTALLERS } from "../../src/installers/registry.js";
import { fakeContext } from "../helpers.js";

const usage = readFileSync("docs/USAGE.md", "utf8");
const readme = readFileSync("README.md", "utf8");

/** Every line that starts with `vk` in a shell block. */
const examples = [...`${readme}\n${usage}`.matchAll(/```bash\n([\s\S]*?)```/g)]
  .flatMap((match) => (match[1] ?? "").split("\n"))
  .filter((line) => line.startsWith("vk "));

/** Follows the words of an example to its command, and returns the full name and the rest. */
function resolve(line: string): { command: Command; name: string; rest: string[] } {
  const { program } = createProgram(fakeContext());
  const words = (line.match(/"[^"]*"|\S+/g) ?? []).slice(1);
  let command = program;
  const names: string[] = [];
  for (;;) {
    const next = command.commands.find((item) => item.name() === words[0]);
    if (!next) return { command, name: names.join(" "), rest: words };
    names.push(words.shift() ?? "");
    command = next;
  }
}

/** The full names of all commands that do something. */
function leaves(command: Command, prefix = ""): string[] {
  return command.commands.flatMap((item) => {
    const name = `${prefix}${item.name()}`;
    return item.commands.length > 0 ? leaves(item, `${name} `) : [name];
  });
}

describe("the docs", () => {
  it.each(examples)("shows a command that exists: %s", (line) => {
    const { command, rest } = resolve(line);
    expect(command.commands).toEqual([]);
    const known = [...command.options, ...createProgram(fakeContext()).program.options];
    // What follows `--` belongs to the task, not to vk.
    const own = rest.includes("--") ? rest.slice(0, rest.indexOf("--")) : rest;
    const flags = own.filter((word) => word.startsWith("-"));
    expect(flags.filter((flag) => !known.some(({ long }) => long === flag))).toEqual([]);
  });

  it("covers every command", () => {
    const shown = new Set(examples.map((line) => resolve(line).name));
    // The usage guide explains bugfix and hotfix through feature and release.
    const all = leaves(createProgram(fakeContext()).program).filter(
      (name) => !/^gf:(?:bugfix|hotfix):/.test(name),
    );
    expect(all.filter((name) => !shown.has(name))).toEqual([]);
  });

  it("lists every tool", () => {
    expect(INSTALLERS.filter(({ id }) => !usage.includes(`\`${id}\``))).toEqual([]);
  });

  it("shows a config that is valid", () => {
    const config = /```json\n(\{\n {2}"\$schema"[\s\S]*?)```/.exec(usage)?.[1] ?? "";
    expect(() => parseConfig(JSON.parse(config), "USAGE.md")).not.toThrow();
  });

  it("links to a diagram that exists, because npm does not draw Mermaid", () => {
    const image = /main\/(docs\/images\/[\w-]+\.svg)/.exec(readme)?.[1] ?? "";
    expect(existsSync(image)).toBe(true);
    expect(readme).not.toContain("```mermaid");
    expect(readme.match(/CONTRIBUTING\.md/g)).toHaveLength(1);
  });
});
