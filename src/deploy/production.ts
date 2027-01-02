// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { NOTHING, perform } from "../cli/allowed.js";
import type {
  Asking,
  CliContext,
  CommandResult,
  DeployPlan,
  GlobalOptions,
} from "../types/index.js";

const TEST_NAMES =
  /^(?:dev|develop|development|test|testing|qa|stage|staging|preview|sandbox|demo)(?:[-_].*)?$/i;

/** Variables that tools for agents set in the commands that they run. */
const AGENT_VARIABLES = [
  "BRK_AGENT",
  "AI_AGENT",
  "CLAUDECODE",
  "ANTIGRAVITY_AGENT",
  "GEMINI_CLI",
  "CODEX_THREAD_ID",
  "AUGMENT_AGENT",
  "AMP_CURRENT_THREAD_ID",
];

/**
 * Whether an environment serves real visitors. Everything counts as production unless its name
 * clearly says otherwise, which is the safe side.
 */
export const isProduction = (environment: string | undefined): boolean =>
  environment === undefined || !TEST_NAMES.test(environment);

/** Stops an agent, whatever options it passes. */
export function refuseAgent(what: string, { env }: CliContext): void {
  if (AGENT_VARIABLES.some((name) => Boolean(env[name]))) {
    throw new CliError(`${what} needs a person, and an agent runs this command.`);
  }
}

/**
 * Asks before a deployment changes. For production a person types the name of the app in a
 * terminal each time, and `--yes` does not replace that. The same goes for what costs money.
 */
export async function performDeploy(
  { plan, notes, app, environment, costs }: DeployPlan,
  data: Record<string, unknown>,
  context: CliContext,
  options: GlobalOptions,
  { confirm, ask }: Asking,
  change: () => Partial<CommandResult>,
): Promise<CommandResult> {
  const all = { ...data, environment: environment ?? null, notes };
  const show = (lines: string[]): void => {
    context.stderr(lines.map((line) => `  ${line}\n`).join(""));
  };
  const isLive = isProduction(environment);
  if (options.dryRun || !(isLive || costs)) {
    if (!options.dryRun && !options.json) {
      show(notes);
    }
    const result = await perform(plan, all, context, options, confirm, change);
    return options.dryRun ? { ...result, text: [...result.text, ...notes] } : result;
  }
  const what = costs ? "Something that costs money" : "A change in production";
  refuseAgent(what, context);
  if (!context.interactive || options.json) {
    throw new CliError(
      `${what} needs a person in a terminal each time. --yes does not replace that. See the plan with --dry-run.`,
    );
  }
  show([...plan, ...notes]);
  const typed = await ask(
    `This ${costs ? "costs money" : "changes production"}. Type ${app} to go on:`,
    "",
  );
  if (typed.trim() !== app) {
    return NOTHING;
  }
  const result = change();
  return {
    ...result,
    data: { ...all, ...result.data, dryRun: false },
    text: result.text ?? [`Done: ${plan.join(", ")}.`],
  };
}
