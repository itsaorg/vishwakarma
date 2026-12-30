// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, ExecResult, NpmPackage } from "../types/index.js";
import { findCommand } from "../util/find-command.js";
import { isRecord, readJson } from "../util/read-json.js";
import { findRepoRoot } from "../util/repo-root.js";
import { compareVersions, maxVersion } from "../util/version.js";

/** The registry can be slow, and npm itself needs a few seconds to start. */
const SLOW_MS = 90_000;

const NO_NPM = "npm was not found next to Node.js. Install Node.js again.";

/**
 * On Windows npm is a script that needs a shell, so vk starts the program behind it. Returns
 * null when that is missing.
 */
function command({ env, platform }: CliContext, args: string[]): [string, ...string[]] | null {
  if (platform !== "win32") {
    return ["npm", ...args];
  }
  const found = findCommand(env, platform, "npm");
  const cli = found && path.join(path.dirname(found), "node_modules", "npm", "bin", "npm-cli.js");
  return cli && existsSync(cli) ? [process.execPath, cli, ...args] : null;
}

/** Runs npm and captures what it says. */
export function npm(context: CliContext, root: string, args: string[]): ExecResult {
  const found = command(context, args);
  if (!found) {
    return { code: null, stdout: "", stderr: NO_NPM };
  }
  const [file, ...rest] = found;
  return context.exec(file, rest, root, undefined, SLOW_MS);
}

/** Runs npm where a person can watch it, and stops when it fails. */
export function npmRun(context: CliContext, root: string, args: string[]): void {
  const found = command(context, args);
  if (!found) {
    throw new CliError(NO_NPM);
  }
  const code = context.run(found, root);
  if (code !== 0) {
    throw new CliError(`npm ${args[0] ?? ""} failed with exit code ${String(code)}.`);
  }
}

/** Reads the package of this repo. */
export function openPackage(context: CliContext): NpmPackage {
  const root = findRepoRoot(context.cwd);
  const manifest = readJson(path.join(root, "package.json"));
  if (!isRecord(manifest) || typeof manifest.name !== "string") {
    throw new CliError("This repo has no package.json with a name.");
  }
  const version = typeof manifest.version === "string" ? manifest.version : "0.0.0";
  return { context, root, name: manifest.name, version, manifest };
}

/** Lists the versions of a package on the registry. An unknown package has none. */
export function publishedVersions({ context, root }: NpmPackage, name: string): string[] {
  const { code, stdout, stderr } = npm(context, root, ["view", name, "versions", "--json"]);
  if (code !== 0) {
    if (`${stdout}${stderr}`.includes("E404")) {
      return [];
    }
    throw new CliError(`npm could not look for ${name}: ${stderr.trim()}`);
  }
  const list: unknown = JSON.parse(stdout.trim() || "[]");
  return [list].flat().map(String);
}

/** The npm user, or null when nobody is signed in. */
export function npmUser(context: CliContext, root: string): string | null {
  const { code, stdout } = npm(context, root, ["whoami"]);
  return code === 0 ? stdout.trim() : null;
}

/** Keeps `latest` on the highest version, so a fix for an old line does not take it over. */
export function distTag(
  version: string,
  published: string[],
  env: NodeJS.ProcessEnv,
): { tag: string; reason: string } {
  const wanted = env.NPM_DIST_TAG?.trim();
  if (wanted) {
    return { tag: wanted, reason: "NPM_DIST_TAG is set" };
  }
  const max = maxVersion(published);
  if (max === null || compareVersions(version, max) >= 0) {
    return { tag: "latest", reason: max ? `not below ${max}` : "the first version" };
  }
  // npm refuses a tag that reads like a version range, such as v1.
  return { tag: `line-v${version.split(".")[0] ?? "0"}`, reason: `below ${max}` };
}
