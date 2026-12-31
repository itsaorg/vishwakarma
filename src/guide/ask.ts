// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { ExitCode } from "../cli/exit-code.js";
import type { Confirm } from "../cli/allowed.js";
import { loadConfig } from "../config/load.js";
import { openFlow } from "../git-flow/repo.js";
import type { Advice, CliContext, FlowType, GuideRepo, ShellCommand } from "../types/index.js";
import { isRecord } from "../util/read-json.js";
import { findRepoRoot } from "../util/repo-root.js";
import { guideFiles } from "./files.js";
import { readLine } from "./read-line.js";
import { findAdvice } from "./rules.js";

/** The replacement ran, so the shell must not run the typed command too. */
const REPLACED = 3;

/** Opens a repo that has a config of vk. The guide leaves every other repo alone. */
function openRepo(context: CliContext, folder: string): GuideRepo | null {
  if (!existsSync(folder) || !loadConfig(findRepoRoot(folder)).config) {
    return null;
  }
  const flow = openFlow(
    { ...context, cwd: folder },
    { yes: false, json: false, dryRun: false, verbose: false },
  );
  const flowOf = (branch: string) => {
    const found = Object.entries(flow.config.prefixes).find(([, prefix]) =>
      branch.startsWith(prefix),
    );
    return found ? { type: found[0] as FlowType, name: branch.slice(found[1].length) } : null;
  };
  return {
    flowOf,
    current: () => {
      const branch = flow.vcs.currentBranch();
      return { branch, type: flowOf(branch)?.type ?? null };
    },
    isMerging: () => flow.vcs.isMerging(),
  };
}

/** Shows an argument in quotes that Bash, Zsh and PowerShell all read. */
const quote = (arg: string): string =>
  /^(?:<\w+>|[\w@+=:,./-]+)$/.test(arg) ? arg : `'${arg.replaceAll("'", "’")}'`;

/** What to say about a command that has a vk version. */
function explain({ words }: ShellCommand, advice: Advice): string {
  const typed = words.slice(0, words[0] === "gh" ? 3 : 2).join(" ");
  const use = ["vk", ...advice.vk.map(quote)].join(" ");
  const where = advice.folder ? ` (in ${advice.folder})` : "";
  return `👉 ${typed} has a vk version. Use this instead${where}:\n\n   ${use}\n\n   ${advice.why}\n`;
}

/** The first command that has a vk version. */
function firstAdvice(commands: ShellCommand[], context: CliContext) {
  for (const command of commands) {
    const advice = findAdvice(command.words, command.cwd, (folder) => openRepo(context, folder));
    if (advice) {
      return { command, advice };
    }
  }
  return null;
}

/** The command that Claude Code is about to run. */
function fromHook(context: CliContext): ShellCommand[] {
  const input: unknown = JSON.parse(context.stdin());
  const tool = isRecord(input) && isRecord(input.tool_input) ? input.tool_input : {};
  if (!isRecord(input) || typeof tool.command !== "string" || typeof input.cwd !== "string") {
    return [];
  }
  return readLine(tool.command, input.cwd, input.tool_name === "PowerShell");
}

/** Answers a shell or Claude Code. Zero lets the command run, 2 stops it, 3 says vk ran. */
async function answer(
  [kind, how, ...rest]: string[],
  context: CliContext,
  confirm: Confirm,
  main: string,
): Promise<number> {
  const { home, env, cwd } = context;
  if (env.CI || !guideFiles(home).some((file) => existsSync(file))) {
    return ExitCode.success;
  }
  let commands: ShellCommand[] = [];
  if (kind === "hook") {
    commands = fromHook(context);
  } else if (how === "--line") {
    commands = readLine(Buffer.from(rest[0] ?? "", "base64").toString("utf8"), cwd, true);
  } else if (how === "--") {
    commands = [{ words: rest, cwd }];
  }
  const found = firstAdvice(commands, context);
  if (!found) {
    return ExitCode.success;
  }
  const { advice } = found;
  context.stderr(explain(found.command, advice));
  if (kind === "hook" || !context.interactive) {
    return ExitCode.blocked;
  }
  if (advice.exact && commands.length === 1) {
    if (!(await confirm("Run that instead?"))) {
      return ExitCode.blocked;
    }
    const code = context.run([process.execPath, main, ...advice.vk], cwd);
    return code === 0 ? REPLACED : ExitCode.blocked;
  }
  context.stderr(`   To skip the guide once: command ${found.command.words[0] ?? "git"} ...\n`);
  return ExitCode.blocked;
}

/**
 * `vk guide check` and `vk guide hook`, which only shells and Claude Code call. A problem in here
 * must never stop somebody's work, so then the command runs as it is.
 */
export async function askGuide(
  args: string[],
  context: CliContext,
  confirm: Confirm,
  main: string,
): Promise<number> {
  try {
    return await answer(args, context, confirm, main);
  } catch (error) {
    // Ctrl+C at the question is a no.
    const isNo = error instanceof Error && error.name === "ExitPromptError";
    return isNo ? ExitCode.blocked : ExitCode.success;
  }
}
