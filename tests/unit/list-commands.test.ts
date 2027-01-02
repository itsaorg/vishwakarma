// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { NAMED_KINDS } from "../../src/cli/command-kinds.js";
import { runCli } from "../../src/cli/program.js";
import type { CommandInfo } from "../../src/types/index.js";
import { fakeContext } from "../helpers.js";

/** What `vk commands --json` prints. */
async function list(): Promise<CommandInfo[]> {
  const context = fakeContext();
  expect(await runCli(["commands", "--json"], context)).toBe(0);
  return (JSON.parse(context.out()) as { commands: CommandInfo[] }).commands;
}

const FLOWS = ["feature", "bugfix", "hotfix", "release", "support"];
/** A new command goes here, or into `command-kinds.ts` when it changes nothing. */
const CHANGES = [
  ...FLOWS.flatMap((type) => ["start", "publish", "finish"].map((step) => `gf:${type}:${step}`)),
  ...["gf:release:backmerge", "alias remove", "vcs clone", "guide on", "guide off"],
  ...["machine install", "machine update", "machine uninstall", "config init", "config migrate"],
  ...["setup", "check", "build", "test", "run", "clean", "hook install", "hook run"],
  ...["git:setup", "git:commit", "git:pull", "git:switch", "git:sync:base", "git:upstream:set"],
  ...["git:tag:version", "gh:codeowners", "gh:project:init", "gh:label:sync", "gh:issue:claim"],
  ...["gh:issue:renew", "gh:issue:move", "gh:org:ruleset", "gh:pr:edit", "gh:pr:assign"],
  ...["gh:pr:review:merge", "gh:pr:dependabot merge", "gh:pr:dependabot close", "gh:run:rerun"],
  ...["gh:issue:create", "gh:issue:seed", "gh:comment:create", "gh:milestone:ensure"],
  ...["gh:repo:create", "gh:repo:visibility", "npm:deps:add", "npm:deps:remove"],
  ...["npm:deps:update", "npm:publish:worker", "npm:release", "changeset:add", "changeset:version"],
  "deploy:init",
  "deploy:preview",
  "deploy:rollback",
  "deploy:run",
];

describe("vk commands", () => {
  it("says for every command whether it changes something", async () => {
    const commands = await list();
    const names = commands.map(({ name }) => name);
    expect(NAMED_KINDS.filter((name) => !names.includes(name))).toEqual([]);
    const changes = commands.filter(({ kind }) => kind === "change").map(({ name }) => name);
    expect(changes.sort()).toEqual(CHANGES.sort());
  });

  it("gives the arguments and options", async () => {
    const commands = await list();
    const find = (name: string) => commands.find((command) => command.name === name);
    expect(find("machine install")).toMatchObject({
      kind: "change",
      arguments: [{ name: "tools", isRequired: false, isRepeatable: true }],
      options: [{ flag: "--profile", takesValue: true, isRequired: false, default: "base" }],
    });
    expect(find("gh:issue:create")?.options).toMatchObject([
      { flag: "--title", isRequired: true, isRepeatable: false },
      { flag: "--body-file", isRequired: true },
      { flag: "--label", isRepeatable: true },
      { flag: "--assignee", isRepeatable: true },
      { flag: "--milestone", isRequired: false },
    ]);
    expect(find("git:commit")?.options[0]).toMatchObject({ flag: "--all", takesValue: false });
    expect(find("gf:feature:start")?.options.map(({ flag }) => flag)).toContain("--no-issue");
  });

  it("prints one line for each command, and leaves groups out", async () => {
    const context = fakeContext();
    await runCli(["commands"], context);
    const lines = context.out().trim().split("\n");
    expect(lines).toHaveLength((await list()).length);
    expect(lines.some((line) => /^config {2}/.test(line))).toBe(false);
  });
});
