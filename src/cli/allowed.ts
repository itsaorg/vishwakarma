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

/** Shows the plan, asks, and then makes the change. Every command that others notice uses it. */
export async function perform(
  plan: string[],
  data: Record<string, unknown>,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
  change: () => Partial<CommandResult> | Promise<Partial<CommandResult>>,
): Promise<CommandResult> {
  if (options.dryRun) {
    return { data: { ...data, plan, dryRun: true }, text: plan.map((line) => `Would ${line}`) };
  }
  const question = plan.join(", ");
  const sentence = question.charAt(0).toUpperCase() + question.slice(1);
  if (!(await allowed(`${sentence}?`, context, options, confirm))) {
    return NOTHING;
  }
  const result = await change();
  return {
    ...result,
    data: { ...data, ...result.data, dryRun: false },
    text: result.text ?? [`Done: ${question}.`],
  };
}
