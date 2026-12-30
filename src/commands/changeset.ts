// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { isChangeset } from "../git-flow/changeset.js";
import { assertClean, git, openFlow } from "../git-flow/repo.js";
import { npmRun, openPackage } from "../npm/client.js";
import type {
  ChangesetRequest,
  CliContext,
  CommandResult,
  FlowContext,
  FlowType,
  GlobalOptions,
} from "../types/index.js";
import { readText } from "../util/arguments.js";

const BUMPS = ["patch", "minor", "major"];

/** Refuses a branch where the command would do harm. */
function assertBranch(flow: FlowContext, types: FlowType[], what: string): string {
  const branch = git(flow, ["branch", "--show-current"]);
  if (!types.some((type) => branch.startsWith(flow.config.prefixes[type]))) {
    throw new CliError(
      `${what} works on ${types.join(", ")} branches, not on ${branch || "a detached commit"}.`,
      ExitCode.blocked,
    );
  }
  return branch;
}

/** Starts the Changesets of the repo, where a person can watch it. */
function changesets(flow: FlowContext, args: string[]): void {
  const bin = path.join(flow.root, "node_modules", "@changesets", "cli", "bin.js");
  if (!existsSync(bin)) {
    throw new CliError("This repo has no @changesets/cli. Run: vk setup");
  }
  const code = flow.cli.run([process.execPath, bin, ...args], flow.root);
  if (code !== 0) {
    throw new CliError(`changeset ${args[0] ?? ""} failed with exit code ${String(code)}.`);
  }
}

const pending = (root: string): string[] => {
  const folder = path.join(root, ".changeset");
  return existsSync(folder) ? readdirSync(folder).filter(isChangeset) : [];
};

/** `vk changeset:add`: writes the note, or lets Changesets ask when nothing was given. */
export function changesetAdd(
  { bump, summary, bodyFile, package: names }: ChangesetRequest,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const flow = openFlow(context, options);
  const branch = assertBranch(flow, ["feature", "bugfix", "hotfix", "support"], "changeset:add");
  const folder = path.join(flow.root, ".changeset");
  if (!existsSync(path.join(folder, "config.json"))) {
    throw new CliError("This repo does not use Changesets: .changeset/config.json is missing.");
  }
  if (!bump && !summary && !bodyFile) {
    if (!context.interactive || options.json || options.dryRun) {
      throw new CliError("Pass --bump and --summary, or --bump and --body-file.");
    }
    changesets(flow, ["add"]);
    return {
      data: { pending: pending(flow.root) },
      text: ["Commit the new file with the change."],
    };
  }
  if (!bump || !BUMPS.includes(bump)) {
    throw new CliError(`Pass --bump with one of: ${BUMPS.join(", ")}.`);
  }
  if (Boolean(summary) === Boolean(bodyFile)) {
    throw new CliError("Pass either --summary or --body-file.");
  }
  const text = (bodyFile ? readText(context, bodyFile) : (summary ?? "")).trim();
  const packages = names ?? [openPackage(context).name];
  const stem = branch.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();
  let name = `${stem}.md`;
  for (let count = 2; existsSync(path.join(folder, name)); count++) {
    name = `${stem}-${String(count)}.md`;
  }
  const lines = packages.map((item) => `${JSON.stringify(item)}: ${bump}`);
  if (!options.dryRun) {
    writeFileSync(path.join(folder, name), `---\n${lines.join("\n")}\n---\n\n${text}\n`);
  }
  const file = `.changeset/${name}`;
  return {
    data: { file, bump, packages, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would write" : "Wrote"} ${file}`],
  };
}

/** `vk changeset:status` */
export function changesetStatus(context: CliContext, options: GlobalOptions): CommandResult {
  const flow = openFlow(context, options);
  const files = pending(flow.root);
  if (files.length > 0) {
    changesets(flow, ["status", "--verbose"]);
  }
  return {
    data: { pending: files },
    text: files.length ? files : ["There are no changesets."],
  };
}

/** `vk changeset:version`: turns the notes into a version and a changelog. */
export function changesetVersion(context: CliContext, options: GlobalOptions): CommandResult {
  const flow = openFlow(context, options);
  const branch = assertBranch(flow, ["release", "hotfix"], "changeset:version");
  assertClean(flow, flow.root);
  const files = pending(flow.root);
  if (!options.dryRun) {
    changesets(flow, ["version"]);
    if (existsSync(path.join(flow.root, "package-lock.json"))) {
      // Changesets leaves the old version in the lockfile.
      npmRun(context, flow.root, ["install", "--package-lock-only", "--ignore-scripts"]);
    }
  }
  const { version } = openPackage(context);
  const type = branch.startsWith(flow.config.prefixes.release) ? "release" : "hotfix";
  const wanted = branch.slice(flow.config.prefixes[type].length);
  return {
    data: { version, used: files, dryRun: options.dryRun },
    text: options.dryRun
      ? files.map((file) => `Would use ${file}`)
      : [`The version is ${version}.`],
    warnings:
      options.dryRun || version === wanted
        ? []
        : [`The branch is named ${wanted}, but the version is ${version}.`],
  };
}
