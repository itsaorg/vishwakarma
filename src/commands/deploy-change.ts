// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { perform } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { redact } from "../output/redact.js";
import { isProduction, performDeploy, refuseAgent } from "../deploy/production.js";
import { getDeployProvider } from "../deploy/providers.js";
import { runProviderCommand, watchProviderCommand } from "../deploy/run.js";
import { pickEnvironment, pickTarget, requireDeployments } from "../deploy/target.js";
import type {
  Asking,
  CliContext,
  CommandResult,
  DeployPlace,
  GlobalOptions,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { createGit } from "../vcs/git.js";

const UPLOAD_MS = 10 * 60_000;
const VERSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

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

/** What is deployed: the branch and its commit, and whether all of it is committed. */
function sourceOf(root: string, context: CliContext) {
  const git = createGit(context, root);
  const branch = git.currentBranch();
  const commit = git.resolve("HEAD");
  if (commit === null) {
    throw new CliError("This repo has no commit yet, so there is nothing to deploy.");
  }
  // The message goes through the shell of Windows, which gives some characters a meaning.
  const message = `${branch || "no branch"} at ${commit.slice(0, 7)}`.replace(/[^\w ./-]/g, "-");
  return { branch, message, hasChanges: git.hasChanges() };
}

function needsConfig({ target, name }: DeployPlace): void {
  if (!target.config) {
    throw new CliError(
      `Target "${name}" names no config file, so vk does not know what to upload. Add it with: vk deploy:init`,
    );
  }
}

const UNCOMMITTED = "Files that are not committed are deployed too.";

/** `vk deploy:preview`: uploads the branch to a test address. No visitor sees it. */
export async function deployPreview(
  targetName: string | undefined,
  request: { env?: string },
  context: CliContext,
  options: GlobalOptions,
  { confirm }: Asking,
): Promise<CommandResult> {
  const place = placeOf(targetName, request.env, context);
  const { root, name, target, environment, change, label } = place;
  needsConfig(place);
  const isLive = isProduction(environment);
  if (isLive && !options.dryRun) {
    refuseAgent("A preview with the data and the secrets of production", context);
  }
  const { branch, message, hasChanges } = sourceOf(root, context);
  const alias = change.aliasOf(branch, target, environment);
  if (alias === null) {
    throw new CliError(`No test address can be made from the branch "${branch}".`);
  }
  const command = change.previewCommand(target, { environment, alias, message });
  const notes = [
    ...(isLive ? ["The preview uses the data and the secrets of production."] : []),
    ...(hasChanges ? [UNCOMMITTED] : []),
  ];
  const plan = [`upload ${message} as a preview of ${label}`, `run ${command.join(" ")}`];
  const data = { name, app: target.app, alias, command: command.join(" ") };
  // A preview changes nothing for visitors, so a plain yes is enough.
  const result = await perform(
    plan,
    { ...data, environment: environment ?? null, notes },
    context,
    options,
    confirm,
    () => {
      context.progress?.(`Uploading ${label}`);
      const { code, stdout, stderr } = runProviderCommand(context, root, command, UPLOAD_MS);
      if (code !== 0) {
        throw new CliError(
          redact((stderr || stdout).trim()) || "Wrangler is not installed, or it took too long.",
        );
      }
      const url = change.parsePreview(stdout);
      return {
        data: { url },
        text: [url ?? "The preview is uploaded, but no address came. Look at its settings."],
      };
    },
  );
  return { ...result, warnings: [...(result.warnings ?? []), ...notes] };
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
  const { root, name, target, environment, change, label } = place;
  needsConfig(place);
  const { message, hasChanges } = sourceOf(root, context);
  if (hasChanges && isProduction(environment) && !options.dryRun) {
    throw new CliError("Commit your changes first. Production only gets what is committed.");
  }
  const command = change.deployCommand(target, { environment, message });
  return performDeploy(
    {
      plan: [`deploy ${message} to ${label}`, `run ${command.join(" ")}`],
      notes: hasChanges ? [UNCOMMITTED] : [],
      app: target.app,
      environment,
    },
    { name, app: target.app, command: command.join(" ") },
    context,
    options,
    asking,
    () => {
      watchProviderCommand(context, root, command);
      return { text: [`Deployed ${message} to ${label}.`] };
    },
  );
}

/** `vk deploy:rollback`: goes back to an earlier version. */
export async function deployRollback(
  targetName: string | undefined,
  request: { env?: string; to?: string },
  context: CliContext,
  options: GlobalOptions,
  asking: Asking,
): Promise<CommandResult> {
  const { root, name, target, environment, change, label } = placeOf(
    targetName,
    request.env,
    context,
  );
  if (request.to !== undefined && !VERSION.test(request.to)) {
    throw new CliError("--to needs the full id of a version. See them with: vk deploy:list");
  }
  const answer = runProviderCommand(context, root, change.historyCommand(target, environment));
  if (answer.code !== 0) {
    throw new CliError(
      redact((answer.stderr || answer.stdout).trim()) || "The earlier deployments cannot be read.",
    );
  }
  const { current, previous } = change.parseHistory(answer.stdout);
  const version = request.to ?? previous;
  if (version === null) {
    throw new CliError(`${label} has no earlier version to go back to.`);
  }
  if (current.length === 1 && current[0] === version) {
    throw new CliError(`${label} already runs ${version}.`);
  }
  const command = change.rollbackCommand(target, {
    environment,
    version,
    message: "vk deploy rollback",
  });
  return performDeploy(
    {
      plan: [
        `take ${label} back from ${current.join(" and ") || "its version"} to ${version}`,
        `run ${command.join(" ")}`,
      ],
      notes: [`Only the code goes back. ${change.keeps}`],
      app: target.app,
      environment,
    },
    { name, app: target.app, from: current, to: version, command: command.join(" ") },
    context,
    options,
    asking,
    () => {
      watchProviderCommand(context, root, command);
      return { text: [`${label} runs ${version} again. ${change.keeps}`] };
    },
  );
}
