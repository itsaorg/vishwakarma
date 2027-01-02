// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { perform } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { performDeploy, refuseAgent } from "../deploy/production.js";
import { getDeployProvider } from "../deploy/providers.js";
import { runProviderCommand, watchProviderCommand } from "../deploy/run.js";
import { pickEnvironment, pickTarget, requireDeployments } from "../deploy/target.js";
import { redact } from "../output/redact.js";
import type {
  Asking,
  CliContext,
  CommandResult,
  DeployJob,
  DeployPlace,
  DeployStep,
  GlobalOptions,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { createGit } from "../vcs/git.js";

/** A provider may build the app before it answers. */
const BUILD_MS = 35 * 60_000;

/** Finds the target and the environment, and refuses a provider that vk can only read. */
export function placeOf(
  targetName: string | undefined,
  env: string | undefined,
  context: CliContext,
): DeployPlace {
  const root = findRepoRoot(context.cwd);
  const { name, target } = pickTarget(requireDeployments(root), targetName);
  const { change, title } = getDeployProvider(target.provider);
  if (!change) {
    throw new CliError(`vk can only read from ${title} so far.`);
  }
  const environment = pickEnvironment(name, target, env);
  const label = `${target.app} (${environment ?? "production"})`;
  return { root, name, target, environment, change, label };
}

/** What a provider may look at: the target, the branch with its commit, and its own answers. */
function jobOf({ root, target, environment, label }: DeployPlace, context: CliContext): DeployJob {
  const git = createGit(context, root);
  const branch = git.currentBranch();
  const commit = git.resolve("HEAD");
  if (commit === null) {
    throw new CliError("This repo has no commit yet, so there is nothing to deploy.");
  }
  return {
    ...{ target, environment, label, branch },
    // The message goes through the shell of Windows, which gives some characters a meaning.
    message: `${branch || "no branch"} at ${commit.slice(0, 7)}`.replace(/[^\w ./-]/g, "-"),
    hasChanges: git.hasChanges(),
    remoteUrl: () => git.remoteUrl(),
    isPushed: () => git.isOnRemote(branch),
    read: (command) => {
      const { code, stdout, stderr } = runProviderCommand(context, root, command);
      if (code !== 0) {
        throw new CliError(
          redact((stderr || stdout).trim()) ||
            `${command[0]} gave no answer. Is it installed? vk machine install ${command[0]}`,
        );
      }
      return stdout;
    },
  };
}

/** Makes the change. Its output is shown live, unless vk has to read it or to write to it. */
function make(step: DeployStep, { root, label }: DeployPlace, context: CliContext) {
  const { command, input, isQuiet, done } = step;
  if (!isQuiet && input === undefined) {
    watchProviderCommand(context, root, command);
    return done("");
  }
  context.progress?.(`${command[0]} works on ${label}`);
  const { code, stdout, stderr } = runProviderCommand(context, root, command, BUILD_MS, input);
  if (code !== 0) {
    throw new CliError(
      redact((stderr || stdout).trim()) || `${command[0]} is not installed, or it took too long.`,
    );
  }
  return done(stdout);
}

function dataOf({ name, target, environment }: DeployPlace, { command, data }: DeployStep) {
  return {
    ...{ name, app: target.app, environment: environment ?? null },
    ...data,
    command: command.join(" "),
  };
}

const planOf = ({ plan, command }: DeployStep): string[] => [plan, `run ${command.join(" ")}`];

/** `vk deploy:preview`: puts the branch on a test address. No visitor sees it. */
export async function deployPreview(
  targetName: string | undefined,
  request: { env?: string; remove?: boolean },
  context: CliContext,
  options: GlobalOptions,
  asking: Asking,
): Promise<CommandResult> {
  const place = placeOf(targetName, request.env, context);
  const { change, target } = place;
  const job = jobOf(place, context);
  const step = request.remove ? change.removePreview(job) : change.preview(job);
  const { notes, costs, usesLiveData } = step;
  if (usesLiveData && !options.dryRun) {
    refuseAgent("A preview with the data and the secrets of production", context);
  }
  const data = dataOf(place, step);
  const plan = planOf(step);
  if (costs) {
    return performDeploy(
      { plan, notes, app: target.app, environment: place.environment, costs },
      ...([data, context, options, asking, () => make(step, place, context)] as const),
    );
  }
  // It changes nothing for visitors, so a plain yes is enough.
  const result = await perform(plan, { ...data, notes }, context, options, asking.confirm, () =>
    make(step, place, context),
  );
  return { ...result, warnings: [...(result.warnings ?? []), ...notes] };
}

async function change(
  step: DeployStep,
  place: DeployPlace,
  context: CliContext,
  options: GlobalOptions,
  asking: Asking,
): Promise<CommandResult> {
  const { notes, costs } = step;
  const { environment, target } = place;
  return performDeploy(
    { plan: planOf(step), notes, app: target.app, environment, costs },
    dataOf(place, step),
    context,
    options,
    asking,
    () => make(step, place, context),
  );
}

/** `vk deploy:run`: deploys an environment. */
export async function deployRun(
  targetName: string | undefined,
  request: { env?: string },
  context: CliContext,
  options: GlobalOptions,
  asking: Asking,
): Promise<CommandResult> {
  const place = placeOf(targetName, request.env, context);
  const step = place.change.run(jobOf(place, context));
  return change(step, place, context, options, asking);
}

/** `vk deploy:rollback`: goes back to an earlier version. */
export async function deployRollback(
  targetName: string | undefined,
  request: { env?: string; to?: string },
  context: CliContext,
  options: GlobalOptions,
  asking: Asking,
): Promise<CommandResult> {
  const place = placeOf(targetName, request.env, context);
  const step = place.change.rollback(jobOf(place, context), request.to);
  return change(step, place, context, options, asking);
}
