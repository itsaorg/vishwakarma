// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { installAlias, removeAlias } from "../alias/devenv.js";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";

/** `vk alias install | remove`: manages the optional `devenv` command. */
export async function alias(
  action: "install" | "remove",
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const run = action === "install" ? installAlias : removeAlias;
  const plan = run(context, true);
  const changes = plan.status === "installed" || plan.status === "removed";
  if (changes && !options.dryRun && !options.yes) {
    if (!context.interactive || options.json) {
      throw new CliError("Pass --yes to change the alias without a prompt, or --dry-run.");
    }
    const verb = action === "install" ? "Add" : "Remove";
    if (!(await confirm(`${verb} the devenv command in ${plan.directory ?? ""}?`))) {
      return { data: { ...plan, status: "unchanged", files: [] }, text: ["Nothing was changed."] };
    }
  }
  const result = options.dryRun || !changes ? plan : run(context, false);
  const text =
    options.dryRun && changes
      ? [`Would ${action} the devenv command:`, ...plan.files.map((file) => `  ${file}`)]
      : [result.reason];
  return { data: { ...result, dryRun: options.dryRun }, text };
}
