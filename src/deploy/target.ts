// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { DEPLOY_CONTEXT_PATTERN, DEPLOY_ENV_PATTERN } from "../config/schema.js";
import type { DeployTarget } from "../types/index.js";

export function requireDeployments(root: string): Record<string, DeployTarget> {
  const { config } = loadConfig(root);
  return config?.deployments ?? {};
}

export function pickTarget(
  deployments: Record<string, DeployTarget>,
  name?: string,
): { name: string; target: DeployTarget } {
  const names = Object.keys(deployments);
  if (names.length === 0) {
    throw new CliError("No deployment targets configured. Add one with: vk deploy:init");
  }
  if (name !== undefined) {
    const target = deployments[name];
    if (!target) {
      throw new CliError(
        `Unknown deployment target "${name}". Known targets: ${names.join(", ")}.`,
      );
    }
    return { name, target };
  }
  if (names.length === 1) {
    const only = names[0];
    const target = only ? deployments[only] : undefined;
    if (only && target) {
      return { name: only, target };
    }
  }
  throw new CliError(
    `More than one deployment target is configured. Pass one of: ${names.join(", ")}.`,
  );
}

export function checkEnvName(env: string): void {
  if (!DEPLOY_ENV_PATTERN.test(env)) {
    throw new CliError(
      `Environment "${env}" is not valid. Use letters, digits, dashes and underscores.`,
    );
  }
}

export function checkContextName(contextName: string): void {
  if (!DEPLOY_CONTEXT_PATTERN.test(contextName)) {
    throw new CliError(
      `Context "${contextName}" is not valid. Use letters, digits, dots, dashes and underscores, and do not start with a dash.`,
    );
  }
}

export function validateEnv(targetName: string, target: DeployTarget, env: string): void {
  checkEnvName(env);
  if (target.environments.length > 0 && !target.environments.includes(env)) {
    throw new CliError(
      `Target "${targetName}" has no environment "${env}". Known environments: ${target.environments.join(", ")}.`,
    );
  }
}

/** The environment of a change. It is never guessed, because a wrong guess is a deployment. */
export function pickEnvironment(
  name: string,
  target: DeployTarget,
  environment: string | undefined,
): string | undefined {
  const { environments } = target;
  if (environment !== undefined) {
    if (environments.length === 0) {
      checkEnvName(environment);
      throw new CliError(`Target "${name}" has no environments, so leave out --env.`);
    }
    validateEnv(name, target, environment);
  } else if (environments.length > 0) {
    throw new CliError(`Say where, with --env and one of: ${environments.join(", ")}.`);
  }
  return environment;
}
