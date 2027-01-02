// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { performDeploy, refuseAgent } from "../deploy/production.js";
import { runProviderCommand, watchProviderCommand } from "../deploy/run.js";
import type {
  Asking,
  CliContext,
  CommandResult,
  DeployChanges,
  DeploySecrets,
  GlobalOptions,
} from "../types/index.js";
import { placeOf } from "./deploy-change.js";

const SECRET_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function secretsOf({ secrets }: DeployChanges): DeploySecrets {
  if (!secrets) {
    throw new CliError("vk does not handle the secrets of this provider yet. Use its website.");
  }
  return secrets;
}

/** `vk deploy:secret list`: the names of the secrets, and never a value. */
export function deploySecretList(
  targetName: string | undefined,
  request: { env?: string },
  context: CliContext,
): CommandResult {
  const { root, name, target, environment, change, label } = placeOf(
    targetName,
    request.env,
    context,
  );
  const { code, stdout } = runProviderCommand(
    context,
    root,
    secretsOf(change).listCommand(target, environment),
  );
  if (code !== 0) {
    throw new CliError(
      `The secrets of ${label} cannot be read. Is it deployed, and are you signed in?`,
    );
  }
  const secrets = secretsOf(change).parse(stdout);
  return {
    data: { name, app: target.app, environment: environment ?? null, secrets },
    text: secrets.length > 0 ? secrets : [`${label} has no secrets.`],
  };
}

/** `vk deploy:secret set`: the provider's own program asks for the value, so vk never has it. */
export async function deploySecretSet(
  secret: string,
  targetName: string | undefined,
  request: { env?: string },
  context: CliContext,
  options: GlobalOptions,
  asking: Asking,
): Promise<CommandResult> {
  if (!SECRET_NAME.test(secret)) {
    throw new CliError("The name of a secret has only letters, digits and underscores.");
  }
  const { root, name, target, environment, change, label } = placeOf(
    targetName,
    request.env,
    context,
  );
  if (!options.dryRun) {
    refuseAgent("A secret", context);
    if (!context.interactive) {
      throw new CliError("A secret needs a person in a terminal, who types its value.");
    }
  }
  const command = secretsOf(change).setCommand(target, secret, environment);
  return performDeploy(
    {
      plan: [`set the secret ${secret} of ${label}`, `run ${command.join(" ")}`],
      notes: ["The new value is live at once. Type it only when you are asked for it."],
      app: target.app,
      environment,
    },
    { name, app: target.app, secret, command: command.join(" ") },
    context,
    options,
    asking,
    () => {
      watchProviderCommand(context, root, command);
      return { text: [`${label} has the secret ${secret}.`] };
    },
  );
}
