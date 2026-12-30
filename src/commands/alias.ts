// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { removeAlias } from "../alias/remove.js";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";

/** `vk alias remove`: removes the `devenv` command that vk 0.2 could add. */
export async function removeOldAlias(
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const plan = removeAlias(context, true);
  const changes = plan.status === "removed";
  if (changes && !options.dryRun && !options.yes) {
    if (!context.interactive || options.json) {
      throw new CliError("Pass --yes to remove the alias without a prompt, or --dry-run.");
    }
    if (!(await confirm(`Remove the devenv command in ${plan.directory ?? ""}?`))) {
      return { data: { ...plan, status: "unchanged", files: [] }, text: ["Nothing was changed."] };
    }
  }
  const result = options.dryRun || !changes ? plan : removeAlias(context, false);
  const text =
    options.dryRun && changes
      ? ["Would remove the devenv command:", ...plan.files.map((file) => `  ${file}`)]
      : [result.reason];
  return { data: { ...result, dryRun: options.dryRun }, text };
}
