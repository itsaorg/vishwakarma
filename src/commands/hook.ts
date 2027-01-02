// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { guard, isChecked, pushedCommits } from "../hooks/guard.js";
import { hookCommand, HOOKS, installHooks, neededHooks } from "../hooks/install.js";
import { remember, unproven } from "../hooks/proof.js";
import { quoteArg } from "../tasks/quote.js";
import { runCommands } from "../tasks/run.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `vk hook install`: puts the guards in Husky, or in plain Git hooks. */
export async function hookInstall(
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  const hooks = neededHooks(config);
  const plan = installHooks(hooks, root, context, true);
  const changes = plan.filter(({ status }) => status === "installed");
  if (changes.length > 0 && !options.dryRun) {
    if (!options.yes && (!context.interactive || options.json)) {
      throw new CliError("Pass --yes to write the hooks without a prompt, or --dry-run.");
    }
    const list = changes.map(({ hook }) => hook).join(", ");
    if (!options.yes && !(await confirm(`Write ${list}?`))) {
      return { data: { hooks: [] }, text: ["Nothing was changed."] };
    }
    installHooks(hooks, root, context, false);
  }
  const kept = plan.filter(({ status }) => status === "kept");
  return {
    data: { hooks: plan, dryRun: options.dryRun },
    text: plan.map(({ file, status }) =>
      options.dryRun && status === "installed" ? `Would write ${file}` : `${file}: ${status}`,
    ),
    warnings: kept.map(
      ({ hook, file }) =>
        `${file} is not from vk and was kept. Add this to it: ${hookCommand(hook)}`,
    ),
  };
}

/** `vk hook run <name>`: the guard first, then the commands of the config. */
export function hookRun(
  name: string,
  file: string | undefined,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const hook = HOOKS.find((item) => item === name);
  if (!hook) {
    throw new CliError(`"${name}" is not a hook vk runs. Use ${HOOKS.join(" or ")}.`);
  }
  const root = findRepoRoot(context.cwd);
  const { config, warnings } = loadConfig(root);
  const pushed = hook === "pre-push" ? context.stdin() : "";
  guard(hook, context, root, config, pushed);
  const all = config?.hooks[hook] ?? [];
  const given =
    hook !== "pre-push"
      ? all
      : isChecked(context, root, config, pushed)
        ? []
        : unproven(all, pushedCommits(pushed), root, context);
  const skipped = all.filter((command) => !given.includes(command));
  const isMessage = hook === "commit-msg";
  if (isMessage && given.length > 0 && file === undefined) {
    throw new CliError("Pass the file with the commit message, as Git does.");
  }
  const extra = isMessage && file !== undefined ? ` ${quoteArg(file, context.platform)}` : "";
  const commands = given.map((command) => `${command}${extra}`);
  if (!options.dryRun) {
    runCommands(commands, root, context);
    if (hook === "pre-commit") {
      remember(commands, root, context);
    }
  }
  return {
    data: { hook, commands, skipped, dryRun: options.dryRun },
    text: [
      ...skipped.map((command) => `Passed already, so it is not repeated: ${command}`),
      ...(options.dryRun
        ? commands.map((command) => `Would run: ${command}`)
        : [`${hook} passed.`]),
    ],
    warnings,
  };
}
