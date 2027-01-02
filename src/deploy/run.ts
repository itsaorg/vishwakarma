// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { redact } from "../output/redact.js";
import type {
  CliContext,
  DeployEnvironmentStatus,
  DeployLogEntry,
  DeployProvider,
  DeployTarget,
  ExecResult,
} from "../types/index.js";
import { findCommand } from "../util/find-command.js";

const READ_TIMEOUT_MS = 30_000;

/** Runs a provider CLI command, handling `.cmd`/`.bat` shims on Windows. */
export function runProviderCommand(
  context: CliContext,
  root: string,
  command: [string, ...string[]],
  timeoutMs = READ_TIMEOUT_MS,
): ExecResult {
  const [file, ...args] = command;
  if (context.platform === "win32") {
    const found = findCommand(context.env, context.platform, file);
    if (found && /\.(?:cmd|bat)$/i.test(found)) {
      return context.exec("cmd.exe", ["/d", "/c", found, ...args], root, undefined, timeoutMs);
    }
  }
  return context.exec(file, args, root, undefined, timeoutMs);
}

/** Returns a concise failure message from a provider command result. */
function describeFailure(provider: DeployProvider, result: ExecResult): string {
  if (result.code === null) {
    return `${provider.command} is not installed. Install it with: vk machine install ${provider.command}`;
  }
  const detail = redact((result.stderr || result.stdout).trim());
  return detail || `${provider.command} exited with code ${String(result.code)}.`;
}

/** Reads versions (and active traffic percentages when supported) for one environment. */
export function readEnvironmentStatus(
  context: CliContext,
  root: string,
  provider: DeployProvider,
  target: DeployTarget,
  environment?: string,
): DeployEnvironmentStatus {
  const versionResult = runProviderCommand(
    context,
    root,
    provider.versionsCommand(target, environment),
  );
  if (versionResult.code !== 0) {
    return {
      environment: environment ?? null,
      app: target.app,
      versions: [],
      error: describeFailure(provider, versionResult),
    };
  }
  const versions = provider.parseVersions(versionResult.stdout);
  if (provider.deploymentsCommand && provider.parseDeployments && versions.length > 0) {
    const deployResult = runProviderCommand(
      context,
      root,
      provider.deploymentsCommand(target, environment),
    );
    if (deployResult.code === 0) {
      const active = provider.parseDeployments(deployResult.stdout);
      if (active.size > 0) {
        return {
          environment: environment ?? null,
          app: target.app,
          versions: versions.map((version) => {
            const percentage = active.get(version.id);
            return {
              ...version,
              active: percentage !== undefined && percentage > 0,
              percentage: percentage ?? null,
            };
          }),
          error: null,
        };
      }
    }
  }
  return { environment: environment ?? null, app: target.app, versions, error: null };
}

/** Reads recent logs for one target and optional environment. */
export function readTargetLogs(
  context: CliContext,
  root: string,
  provider: DeployProvider,
  target: DeployTarget,
  options: { environment?: string | undefined; limit: number; seconds: number },
): { logs: DeployLogEntry[]; raw: string } {
  const result = runProviderCommand(
    context,
    root,
    provider.logsCommand(target, { environment: options.environment, limit: options.limit }),
    options.seconds * 1000,
  );
  const raw = redact(result.stdout.trim());
  // A streaming log command like `wrangler tail` ends on timeout with code === null and captured output.
  if (result.code === null) {
    if (!result.stdout.trim() && !result.stderr.trim()) {
      throw new CliError(describeFailure(provider, result));
    }
    return { logs: provider.parseLogs(result.stdout, options.limit), raw };
  }
  if (result.code !== 0) {
    throw new CliError(describeFailure(provider, result));
  }
  return { logs: provider.parseLogs(result.stdout, options.limit), raw };
}
