// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, lstatSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { openFlow } from "../git-flow/repo.js";
import { createGithubHost } from "../github/host.js";
import { installHooks, neededHooks, usesHusky } from "../hooks/install.js";
import { runCommands } from "../tasks/run.js";
import type { CliContext, CloneRequest, CommandResult, GlobalOptions } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { createGit } from "../vcs/git.js";
import { gitSetup } from "./git.js";

/** The address of a repo, from its name on GitHub or from an address, and its folder name. */
function readSource(source: string, context: CliContext): { url: string; name: string } {
  const [, owner, repo] = /^(\w[\w-]*)\/([\w.-]+)$/.exec(source) ?? [];
  if (owner && repo && !/^\.+$/.test(repo)) {
    const name = repo.replace(/\.git$/, "");
    const place = { context, root: context.cwd, config: null, owner, repo: name };
    return { url: createGithubHost(place).cloneUrl(), name };
  }
  if (/^https?:\/\/(?:[^/]*:[^/]*|(?:gh[a-z]|github|glpat)[_-][^/]*)@/.test(source)) {
    throw new CliError(
      "This address holds a password, which Git would keep in the repo. Leave it out and sign in with: gh auth login",
    );
  }
  // Only these, because other kinds of address can make Git start a program.
  const address = /^(?:https:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)(?!-).*?([\w.-]+?)(?:\.git)?\/?$/;
  const name = address.exec(source)?.[1];
  if (!name || /^\.+$/.test(name)) {
    throw new CliError(
      `"${source}" is not a repo. Use a name such as acme/app, or an address that starts with https://, ssh:// or git@.`,
    );
  }
  return { url: source, name };
}

/** Refuses a folder that already holds something. */
function assertFree(folder: string): void {
  if (existsSync(folder) && !(lstatSync(folder).isDirectory() && !readdirSync(folder).length)) {
    throw new CliError(`${folder} is already there. Name another folder.`, ExitCode.blocked);
  }
}

/** The command lines that prepare a repo for work: its own task, or what npm needs. */
function setupCommands(folder: string, tasks: string[]): string[] {
  if (tasks.length > 0) {
    return tasks;
  }
  const pkg = readJson(path.join(folder, "package.json"));
  if (!isRecord(pkg)) {
    return [];
  }
  return [isRecord(pkg.scripts) && pkg.scripts.setup ? "npm run setup" : "npm install"];
}

/** Puts a fresh clone on develop, with the commit template and the hooks. Runs nothing in it. */
function prepare(context: CliContext, options: GlobalOptions, wanted?: string) {
  const { vcs, config } = openFlow(context, options);
  const { develop } = config.branches;
  if (!wanted && !vcs.hasBranch(develop) && vcs.hasRemoteBranch(develop)) {
    vcs.createBranch(develop, vcs.remoteBranch(develop));
    vcs.follow(develop);
    vcs.switchTo(develop);
  }
  // The other branch can have another config.
  const flow = openFlow(context, options);
  const { config: own, warnings } = loadConfig(flow.root);
  gitSetup(flow);
  // A repo without vk.json never asked for guards. With Husky, the setup of the repo adds them.
  const hooks =
    own && !usesHusky(flow.root)
      ? installHooks(neededHooks(own), flow.root, context, false).map(({ hook }) => hook)
      : [];
  return { branch: vcs.currentBranch(), hooks, tasks: own?.tasks.setup ?? [], warnings };
}

/** `vk vcs clone`: gets a repo and makes it ready to work in. */
export async function cloneRepo(
  { source, folder: given, branch: wanted }: CloneRequest,
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const { url, name } = readSource(source, context);
  const folder = path.resolve(context.cwd, given ?? name);
  const outside = createGit(context, context.cwd);
  if (wanted !== undefined && (wanted.startsWith("-") || !outside.isBranchName(wanted))) {
    throw new CliError(`"${wanted}" is not the name of a branch.`);
  }
  assertFree(folder);
  if (options.dryRun) {
    return {
      data: { url, folder, branch: wanted ?? null, dryRun: true },
      text: [`Would clone ${url} into ${folder}`],
    };
  }
  const isNew = !existsSync(folder);
  if (!outside.clone(url, folder, wanted)) {
    // Git removes its files itself, unless something stopped it. The folder was empty before.
    if (isNew) {
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
    throw new CliError(
      `Could not clone ${url}. It does not exist, or your sign-in may not read it. Check with: gh auth status`,
    );
  }

  const inside = { ...context, cwd: folder };
  const warnings: string[] = [];
  let ready: ReturnType<typeof prepare>;
  try {
    ready = prepare(inside, options, wanted);
    warnings.push(...ready.warnings);
  } catch (error) {
    // The clone is good, so it stays. A person can repair the config in it.
    const why = error instanceof Error ? error.message : String(error);
    warnings.push(`The branches and hooks are not set up: ${why}`);
    ready = { branch: createGit(context, folder).currentBranch(), hooks: [], tasks: [], warnings };
  }
  const { branch, hooks, tasks } = ready;
  const commands = setupCommands(folder, tasks);
  const line = commands.join(" && ");
  // These commands come from the repo, so they need a person who trusts it.
  const ran =
    commands.length > 0 &&
    context.interactive &&
    !options.json &&
    (options.yes || (await confirm(`Run the setup of ${name}? It runs: ${line}`)));
  if (ran) {
    runCommands(commands, folder, inside);
  }
  const place = path.relative(context.cwd, folder) || ".";
  const next = [
    `cd ${/\s/.test(place) ? `"${place}"` : place}`,
    ...(ran || commands.length === 0 ? [] : [tasks.length > 0 ? "vk setup" : line]),
  ];
  return {
    data: { url, folder, branch, hooks, setup: { commands, ran }, next, dryRun: false },
    text: [
      `Cloned ${url} into ${folder}`,
      `Branch: ${branch || "none yet, because the repo is empty"}`,
      ...(hooks.length > 0 ? [`Hooks: ${hooks.join(", ")}`] : []),
      `Next: ${next.join(", then ")}`,
    ],
    warnings,
  };
}
