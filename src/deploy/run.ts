// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { lstatSync } from "node:fs";
import path from "node:path";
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
import { findCommand, pathFolders } from "../util/find-command.js";

const READ_TIMEOUT_MS = 30_000;
const UNSAFE_CMD_ARG = /[&|<>^"%!\r\n]/;

function assertSafeArgs(args: string[]): void {
  for (const arg of args) {
    if (UNSAFE_CMD_ARG.test(arg)) {
      throw new CliError(`Refusing to run provider command with unsafe argument "${arg}".`);
    }
  }
}

function findExecutableIn(folder: string, name: string, platform: NodeJS.Platform): string | null {
  const extensions = platform === "win32" ? [".exe", ".cmd", ".bat"] : [""];
  for (const extension of extensions) {
    const file = path.join(folder, name + extension);
    try {
      if (!lstatSync(file).isDirectory()) {
        return file;
      }
    } catch {
      // Try the next extension.
    }
  }
  return null;
}

function localBinFolder(root: string): string {
  return path.join(root, "node_modules", ".bin");
}

function isInsideFolder(file: string, folder: string): boolean {
  const relative = path.relative(folder, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Finds a provider CLI first in `node_modules/.bin` of the repo root, then on `PATH`. */
export function findProviderCommand(
  context: CliContext,
  root: string,
  name: string,
): string | null {
  const local = findExecutableIn(localBinFolder(root), name, context.platform);
  if (local) {
    return local;
  }
  if (context.platform === "win32") {
    for (const folder of pathFolders(context.env, context.platform)) {
      const candidate = findExecutableIn(folder, name, context.platform);
      if (candidate) {
        return candidate;
      }
    }
  }
  return findCommand(context.env, context.platform, name);
}

/** The program to start for a provider command, with repo-local programs first. */
function programFor(
  context: CliContext,
  root: string,
  command: [string, ...string[]],
): [string, ...string[]] {
  const [file, ...args] = command;
  assertSafeArgs([file, ...args]);
  const found = findProviderCommand(context, root, file);
  if (found && context.platform === "win32" && /\.(?:cmd|bat)$/i.test(found)) {
    // The folder goes through cmd.exe too, and with "call" it may hold spaces.
    assertSafeArgs([found]);
    return ["cmd.exe", "/d", "/c", "call", found, ...args];
  }
  return [found && isInsideFolder(found, localBinFolder(root)) ? found : file, ...args];
}

/** Runs a provider CLI command, preferring repo-local bins and rejecting unsafe arguments. */
export function runProviderCommand(
  context: CliContext,
  root: string,
  command: [string, ...string[]],
  timeoutMs = READ_TIMEOUT_MS,
  input?: string,
): ExecResult {
  const [file, ...args] = programFor(context, root, command);
  return context.exec(file, args, root, input, timeoutMs);
}

/** Runs a provider CLI command that a person watches, and that may ask something itself. */
export function watchProviderCommand(
  context: CliContext,
  root: string,
  command: [string, ...string[]],
): void {
  const code = context.run(programFor(context, root, command), root);
  if (code === null) {
    throw new CliError(
      `${command[0]} is not installed. Install it with: vk machine install ${command[0]}`,
    );
  }
  if (code !== 0) {
    throw new CliError(`${command[0]} ended with code ${String(code)}. Its output says why.`);
  }
}

/** Returns a concise failure message from a provider command result. */
function describeFailure(
  context: CliContext,
  root: string,
  provider: DeployProvider,
  result: ExecResult,
  timeoutMs: number,
): string {
  const detail = redact((result.stderr || result.stdout).trim());
  if (result.code === null) {
    if (findProviderCommand(context, root, provider.command)) {
      const seconds = String(Math.round(timeoutMs / 1000));
      return detail
        ? `${provider.command} timed out after ${seconds}s: ${detail}`
        : `${provider.command} timed out after ${seconds}s.`;
    }
    return `${provider.command} is not installed. Install it with: vk machine install ${provider.command}`;
  }
  return detail || `${provider.command} exited with code ${String(result.code)}.`;
}

/** Resolves a target's app name to a provider app id when the provider requires it. */
function resolveTarget(
  context: CliContext,
  root: string,
  provider: DeployProvider,
  target: DeployTarget,
): { target: DeployTarget; error: string | null } {
  if (!provider.resolveAppCommand || !provider.parseAppId) {
    return { target, error: null };
  }
  const command = provider.resolveAppCommand(target);
  if (!command) {
    return { target, error: null };
  }
  const result = runProviderCommand(context, root, command);
  if (result.code !== 0) {
    return {
      target,
      error: describeFailure(context, root, provider, result, READ_TIMEOUT_MS),
    };
  }
  try {
    const app = provider.parseAppId(result.stdout, target);
    return { target: { ...target, app }, error: null };
  } catch (error) {
    if (error instanceof CliError) {
      return { target, error: error.message };
    }
    throw error;
  }
}

/** Reads versions (and active traffic percentages when supported) for one environment. */
export function readEnvironmentStatus(
  context: CliContext,
  root: string,
  provider: DeployProvider,
  target: DeployTarget,
  environment?: string,
): DeployEnvironmentStatus {
  const resolved = resolveTarget(context, root, provider, target);
  if (resolved.error !== null) {
    return {
      environment: environment ?? null,
      app: target.app,
      versions: [],
      error: resolved.error,
    };
  }
  const versionResult = runProviderCommand(
    context,
    root,
    provider.versionsCommand(resolved.target, environment),
  );
  if (versionResult.code !== 0) {
    return {
      environment: environment ?? null,
      app: target.app,
      versions: [],
      error: describeFailure(context, root, provider, versionResult, READ_TIMEOUT_MS),
    };
  }
  let versions;
  try {
    versions = provider.parseVersions(versionResult.stdout);
  } catch (error) {
    if (error instanceof CliError) {
      return {
        environment: environment ?? null,
        app: target.app,
        versions: [],
        error: error.message,
      };
    }
    throw error;
  }
  if (provider.deploymentsCommand && provider.parseDeployments && versions.length > 0) {
    const deployResult = runProviderCommand(
      context,
      root,
      provider.deploymentsCommand(resolved.target, environment),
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
  return {
    environment: environment ?? null,
    app: target.app,
    versions,
    error: null,
  };
}

/** Reads recent logs for one target and optional environment. */
export function readTargetLogs(
  context: CliContext,
  root: string,
  provider: DeployProvider,
  target: DeployTarget,
  options: { environment?: string | undefined; limit: number; seconds: number },
): DeployLogEntry[] {
  const resolved = resolveTarget(context, root, provider, target);
  if (resolved.error !== null) {
    throw new CliError(resolved.error);
  }
  const timeoutMs = options.seconds * 1000;
  const result = runProviderCommand(
    context,
    root,
    provider.logsCommand(resolved.target, {
      environment: options.environment,
      limit: options.limit,
    }),
    timeoutMs,
  );
  // A streaming log command like `wrangler tail` ends on timeout with code === null and captured output.
  if (result.code === null) {
    // An app without visitors prints nothing, so only a missing program is an error here.
    if (!result.stdout.trim() && !findProviderCommand(context, root, provider.command)) {
      throw new CliError(describeFailure(context, root, provider, result, timeoutMs));
    }
    return provider.parseLogs(result.stdout, options.limit);
  }
  if (result.code !== 0) {
    throw new CliError(describeFailure(context, root, provider, result, timeoutMs));
  }
  return provider.parseLogs(result.stdout, options.limit);
}
