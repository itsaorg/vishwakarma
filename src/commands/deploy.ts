// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig, parseConfig } from "../config/load.js";
import {
  DEPLOY_CONTEXT_PATTERN,
  DEPLOY_ENV_PATTERN,
  isSafeDeployConfig,
} from "../config/schema.js";
import { DEPLOY_PROVIDERS, getDeployProvider } from "../deploy/providers.js";
import { readEnvironmentStatus, readTargetLogs } from "../deploy/run.js";
import type {
  CliContext,
  CommandResult,
  DeployTarget,
  DeployTargetStatus,
  DeployVersion,
  DetectedDeployTarget,
  GlobalOptions,
} from "../types/index.js";
import { positive } from "../util/arguments.js";
import { isRecord, readJson } from "../util/read-json.js";
import { findRepoRoot } from "../util/repo-root.js";

const TARGET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function detectTarget(
  root: string,
  providerId?: string,
  configPath?: string,
): DetectedDeployTarget {
  if (providerId !== undefined) {
    const provider = getDeployProvider(providerId);
    const detected = provider.detect(root, configPath);
    if (!detected) {
      throw new CliError(`No ${provider.title} config found in ${root}.`);
    }
    return detected;
  }
  for (const provider of DEPLOY_PROVIDERS) {
    const detected = provider.detect(root, configPath);
    if (detected) {
      return detected;
    }
  }
  throw new CliError(`No deployment config found in ${root}.`);
}

function sameTarget(existing: unknown, next: DeployTarget): boolean {
  if (!isRecord(existing)) {
    return false;
  }
  const normalizedExisting = {
    provider: existing.provider,
    app: existing.app,
    ...(existing.config !== undefined ? { config: existing.config } : {}),
    ...(existing.context !== undefined ? { context: existing.context } : {}),
    environments: Array.isArray(existing.environments) ? existing.environments : [],
  };
  const normalizedNext = {
    provider: next.provider,
    app: next.app,
    ...(next.config !== undefined ? { config: next.config } : {}),
    ...(next.context !== undefined ? { context: next.context } : {}),
    environments: next.environments,
  };
  return isDeepStrictEqual(normalizedExisting, normalizedNext);
}

function formatVersion(version: DeployVersion): string {
  const parts = [
    version.number !== null ? `#${String(version.number)}` : null,
    version.id,
    version.active
      ? version.percentage !== null
        ? `[active ${String(version.percentage)}%]`
        : "[active]"
      : null,
    version.tag ? `tag:${version.tag}` : null,
    version.createdAt,
    version.author ? `by ${version.author}` : null,
    version.message ? `- ${version.message}` : null,
  ].filter((part): part is string => Boolean(part));
  return parts.join(" ");
}

function requireDeployments(root: string): Record<string, DeployTarget> {
  const { config } = loadConfig(root);
  return config?.deployments ?? {};
}

function pickTarget(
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

function checkEnvName(env: string): void {
  if (!DEPLOY_ENV_PATTERN.test(env)) {
    throw new CliError(
      `Environment "${env}" is not valid. Use letters, digits, dashes and underscores.`,
    );
  }
}

function checkContextName(contextName: string): void {
  if (!DEPLOY_CONTEXT_PATTERN.test(contextName)) {
    throw new CliError(
      `Context "${contextName}" is not valid. Use letters, digits, dots, dashes and underscores, and do not start with a dash.`,
    );
  }
}

function validateEnv(targetName: string, target: DeployTarget, env: string): void {
  checkEnvName(env);
  if (target.environments.length > 0 && !target.environments.includes(env)) {
    throw new CliError(
      `Target "${targetName}" has no environment "${env}". Known environments: ${target.environments.join(", ")}.`,
    );
  }
}

/** `vk deploy:init`: writes a deployment target from the provider config in this repo. */
export async function deployInit(
  request: { provider?: string; name?: string; config?: string; context?: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  if (request.config !== undefined && !isSafeDeployConfig(request.config)) {
    throw new CliError(
      `Config path "${request.config}" is not valid. Use a relative path inside the repo without '..', with letters, digits, spaces and . _ - /, not starting with -.`,
    );
  }
  if (request.context !== undefined) {
    checkContextName(request.context);
  }
  const root = findRepoRoot(context.cwd);
  const loaded = loadConfig(root);
  if (!loaded.config || !loaded.file) {
    throw new CliError(`No config found in ${root}. Create one with vk config init.`);
  }
  if (loaded.source !== "vk.json") {
    throw new CliError("Move the config to .vishwakarma/vk.json first (run vk config migrate).");
  }
  const detected = detectTarget(root, request.provider, request.config);
  const provider = getDeployProvider(detected.target.provider);
  if (request.context !== undefined) {
    if (!provider.supportsContext) {
      throw new CliError(`Provider "${provider.id}" does not support --context.`);
    }
    detected.target = { ...detected.target, context: request.context };
  }
  const name = request.name ?? detected.name;
  if (!TARGET_ID.test(name)) {
    throw new CliError(
      `Target name "${name}" is not valid. Use lowercase letters, digits and single dashes.`,
    );
  }
  const file = loaded.file;
  const raw = readJson(file);
  if (!isRecord(raw)) {
    throw new CliError(`${file} must contain a JSON object.`);
  }
  const existingDeployments = isRecord(raw.deployments) ? raw.deployments : {};
  const previous = existingDeployments[name];
  if (previous !== undefined && sameTarget(previous, detected.target)) {
    return {
      data: { created: false, updated: false, name, target: detected.target, file },
      text: [`Deployment target "${name}" is already up to date in ${file}.`],
      warnings: loaded.warnings,
    };
  }
  const updated = previous !== undefined;
  const nextRaw = {
    ...raw,
    deployments: {
      ...existingDeployments,
      [name]: detected.target,
    },
  };
  parseConfig(nextRaw, file);
  const verb = updated ? "update" : "add";
  const envs =
    detected.target.environments.length > 0 ? ` (${detected.target.environments.join(", ")})` : "";
  const ctxSuffix = detected.target.context ? `, context ${detected.target.context}` : "";
  const plan = [
    `${verb} deployment target "${name}" (${detected.target.provider}: ${detected.target.app}${ctxSuffix}${envs}) in ${file}`,
  ];
  return perform(
    plan,
    { created: !updated, updated, name, target: detected.target, file },
    context,
    options,
    confirm,
    () => {
      writeFileSync(file, `${JSON.stringify(nextRaw, null, 2)}\n`);
      return {
        data: { created: !updated, updated, name, target: detected.target, file },
        text: [`${updated ? "Updated" : "Added"} deployment target "${name}" in ${file}.`],
        warnings: loaded.warnings,
      };
    },
  );
}

/** `vk deploy:list`: shows configured targets, apps and their deployed versions. */
export function deployList(
  targetName: string | undefined,
  request: { env?: string; context?: string },
  context: CliContext,
): CommandResult {
  if (request.env !== undefined) {
    checkEnvName(request.env);
  }
  if (request.context !== undefined) {
    checkContextName(request.context);
  }
  const root = findRepoRoot(context.cwd);
  const deployments = requireDeployments(root);
  const names = Object.keys(deployments);
  if (names.length === 0) {
    return {
      data: { targets: [] },
      text: ["No deployment targets configured. Add one with: vk deploy:init"],
    };
  }
  const selected =
    targetName !== undefined
      ? [pickTarget(deployments, targetName)]
      : names.flatMap((name) => {
          const target = deployments[name];
          return target ? [{ name, target }] : [];
        });

  if (request.env !== undefined && targetName !== undefined) {
    const only = selected[0];
    if (only) {
      validateEnv(only.name, only.target, request.env);
    }
  }
  if (request.context !== undefined && targetName !== undefined) {
    const only = selected[0];
    if (only && !getDeployProvider(only.target.provider).supportsContext) {
      throw new CliError(`Provider "${only.target.provider}" does not support --context.`);
    }
  }

  const targets: DeployTargetStatus[] = [];
  const warnings: string[] = [];

  for (const { name, target } of selected) {
    const provider = getDeployProvider(target.provider);
    const effectiveTarget =
      request.context !== undefined && provider.supportsContext
        ? { ...target, context: request.context }
        : target;
    const envs: (string | undefined)[] =
      request.env !== undefined
        ? effectiveTarget.environments.length === 0 ||
          effectiveTarget.environments.includes(request.env)
          ? [request.env]
          : []
        : effectiveTarget.environments.length > 0
          ? effectiveTarget.environments
          : [undefined];
    if (envs.length === 0) {
      continue;
    }
    const environments = envs.map((env) => {
      const status = readEnvironmentStatus(context, root, provider, effectiveTarget, env);
      if (status.error) {
        const label = env ? `${name} (${env})` : name;
        warnings.push(`Could not read versions of ${label}: ${status.error}`);
      }
      return status;
    });
    targets.push({
      name,
      provider: effectiveTarget.provider,
      app: effectiveTarget.app,
      config: effectiveTarget.config ?? null,
      context: effectiveTarget.context ?? null,
      environments,
    });
  }

  if (request.env !== undefined && targets.length === 0) {
    throw new CliError(`No deployment target has environment "${request.env}".`);
  }

  const text = targets.flatMap((target) => {
    const ctx = target.context ? `, context: ${target.context}` : "";
    const header = `${target.name} (${target.provider}: ${target.app}${ctx})`;
    const lines = target.environments.flatMap((env) => {
      const label = env.environment ?? "default";
      if (env.error) {
        return [`  ${label}: error - ${env.error}`];
      }
      if (env.versions.length === 0) {
        return [`  ${label}: no versions found`];
      }
      return [`  ${label}:`, ...env.versions.map((version) => `    ${formatVersion(version)}`)];
    });
    return [header, ...lines];
  });

  const hasError = targets.some((target) => target.environments.some((env) => env.error !== null));
  return {
    data: { targets },
    text,
    warnings,
    exitCode: hasError ? ExitCode.error : ExitCode.success,
  };
}

/** `vk deploy:logs`: shows recent logs for a deployment target. */
export function deployLogs(
  targetName: string | undefined,
  request: { env?: string; context?: string; limit: string; seconds: string },
  context: CliContext,
): CommandResult {
  const limit = positive(request.limit);
  const seconds = positive(request.seconds);
  if (request.context !== undefined) {
    checkContextName(request.context);
  }
  const root = findRepoRoot(context.cwd);
  const deployments = requireDeployments(root);
  const { name, target } = pickTarget(deployments, targetName);

  let environment = request.env;
  if (environment !== undefined) {
    validateEnv(name, target, environment);
  } else if (target.environments.length === 1) {
    environment = target.environments[0];
  } else if (target.environments.length > 1) {
    throw new CliError(
      `Target "${name}" has multiple environments. Pass --env with one of: ${target.environments.join(", ")}.`,
    );
  }

  const provider = getDeployProvider(target.provider);
  if (request.context !== undefined && !provider.supportsContext) {
    throw new CliError(`Provider "${provider.id}" does not support --context.`);
  }
  const effectiveTarget =
    request.context !== undefined ? { ...target, context: request.context } : target;
  const logs = readTargetLogs(context, root, provider, effectiveTarget, {
    environment,
    limit,
    seconds,
  });
  const label = environment ? `${name} (${environment})` : name;
  const text =
    logs.length === 0
      ? [`No logs received for ${label} (${effectiveTarget.app}).`]
      : logs.map((entry) => {
          const prefix = [entry.timestamp, entry.level ? `[${entry.level}]` : null]
            .filter((part): part is string => Boolean(part))
            .join(" ");
          return prefix ? `${prefix} ${entry.message}` : entry.message;
        });

  return {
    data: {
      name,
      provider: effectiveTarget.provider,
      app: effectiveTarget.app,
      context: effectiveTarget.context ?? null,
      environment: environment ?? null,
      logs,
    },
    text,
  };
}
