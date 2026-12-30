// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { CliError } from "./cli-error.js";

/** Asks a yes or no question. Tests pass a fake one. */
export type Confirm = (message: string) => Promise<boolean>;

/** The answer when a person says no. */
export const NOTHING: CommandResult = { data: { changed: false }, text: ["Nothing was changed."] };

/** Asks before a change that others see, unless `--yes` is set. */
export async function allowed(
  question: string,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<boolean> {
  if (options.yes) {
    return true;
  }
  if (!context.interactive || options.json) {
    throw new CliError("Pass --yes to change this without a prompt, or --dry-run to see the plan.");
  }
  return confirm(question);
}
