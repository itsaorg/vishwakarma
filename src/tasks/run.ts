// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { quoteArg } from "./quote.js";

/** Runs command lines in order, and stops at the first one that fails. */
export function runCommands(commands: string[], root: string, context: CliContext): void {
  for (const command of commands) {
    context.stderr(`> ${command}\n`);
    const code = context.shell(command, root);
    if (code !== 0) {
      throw new CliError(
        code === null
          ? `${command} did not start.`
          : `${command} failed with exit code ${String(code)}.`,
      );
    }
  }
}

/** `vk run` without a name: every task of the config. */
export function listTasks(context: CliContext): CommandResult {
  const { config, warnings } = loadConfig(findRepoRoot(context.cwd));
  const tasks = config?.tasks ?? {};
  const names = Object.keys(tasks);
  return {
    data: { tasks },
    text: names.length > 0 ? names : ["This repo has no tasks. Add them to .vishwakarma/vk.json."],
    warnings,
  };
}

/** `vk setup`, `vk check` and `vk run <name>`. Extra arguments go to the last command. */
export function task(
  name: string,
  context: CliContext,
  options: GlobalOptions,
  args: string[] = [],
): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, warnings } = loadConfig(root);
  const tasks = config?.tasks ?? {};
  const known = Object.hasOwn(tasks, name) ? (tasks[name] ?? []) : [];
  if (known.length === 0) {
    throw new CliError(`This repo has no ${name} task. Add tasks.${name} to .vishwakarma/vk.json.`);
  }
  const extra = args.map((arg) => ` ${quoteArg(arg, context.platform)}`).join("");
  const commands = [...known.slice(0, -1), `${known.at(-1) ?? ""}${extra}`];
  if (!options.dryRun) {
    runCommands(commands, root, context);
  }
  return {
    data: { task: name, commands, dryRun: options.dryRun },
    text: options.dryRun ? commands.map((command) => `Would run: ${command}`) : [`${name} passed.`],
    warnings,
  };
}
