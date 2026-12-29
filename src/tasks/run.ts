// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import type { CliContext, CommandResult, GlobalOptions, TaskName } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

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

/** `vk setup`, `vk check` and the other tasks of the config. */
export function task(name: TaskName, context: CliContext, options: GlobalOptions): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, warnings } = loadConfig(root);
  const commands = config?.tasks[name];
  if (!commands?.length) {
    throw new CliError(`This repo has no ${name} task. Add tasks.${name} to .devenv/devenv.json.`);
  }
  if (!options.dryRun) {
    runCommands(commands, root, context);
  }
  return {
    data: { task: name, commands, dryRun: options.dryRun },
    text: options.dryRun ? commands.map((command) => `Would run: ${command}`) : [`${name} passed.`],
    warnings,
  };
}
