// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { vkConfigSchema } from "../config/schema.js";
import { createGithubHost } from "../github/host.js";
import { parseGithubRemote } from "../mode/detect.js";
import type {
  CliContext,
  FlowBranch,
  FlowContext,
  FlowType,
  GlobalOptions,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { createGit } from "../vcs/git.js";

/** Reads what the Git Flow commands need to know about this repo. */
export function openFlow(cli: CliContext, options: GlobalOptions): FlowContext {
  const root = findRepoRoot(cli.cwd);
  const { config } = loadConfig(root);
  const vcs = createGit(cli, root);
  const main = vcs.mainCheckout();
  const url = vcs.remoteUrl();
  const github = url !== null && config?.github.mode !== "local-only" && parseGithubRemote(url);
  return {
    cli,
    options,
    config: (config ?? vkConfigSchema.parse({ name: "repo" })).gitFlow,
    root,
    main,
    vcs,
    hasRemote: url !== null,
    host: github ? createGithubHost({ context: cli, root, config, ...github }) : null,
  };
}

/** Builds a branch from its type and short name. Releases and hotfixes are named by version. */
export function flowBranch(flow: FlowContext, type: FlowType, given: string): FlowBranch {
  const { branches, prefixes, tagPrefix } = flow.config;
  const versioned = type === "release" || type === "hotfix";
  const name = versioned && given.startsWith(tagPrefix) ? given.slice(tagPrefix.length) : given;
  if (versioned && !/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(name)) {
    throw new CliError(`A ${type} is named by its version, such as 1.2.0.`);
  }
  const branch = prefixes[type] + name;
  if (!name || name.startsWith("-") || !flow.vcs.isBranchName(branch)) {
    throw new CliError(`"${given}" does not make a valid branch name.`);
  }
  return {
    type,
    name,
    branch,
    base: type === "hotfix" || type === "support" ? branches.main : branches.develop,
    target: versioned || type === "support" ? branches.main : branches.develop,
  };
}

/** Uses the given name, or reads it from the branch that is checked out. */
export function currentBranch(flow: FlowContext, type: FlowType, given?: string): FlowBranch {
  const prefix = flow.config.prefixes[type];
  if (given) {
    return flowBranch(flow, type, given.startsWith(prefix) ? given.slice(prefix.length) : given);
  }
  const branch = flow.vcs.currentBranch();
  if (!branch.startsWith(prefix)) {
    throw new CliError(`${branch || "This checkout"} is not a ${type} branch. Pass its name.`);
  }
  return flowBranch(flow, type, branch.slice(prefix.length));
}

/** Refuses to go on when a checkout has work that is not committed. */
export function assertClean(flow: FlowContext, folder: string): void {
  if (flow.vcs.at(folder).hasChanges()) {
    throw new CliError(
      `${folder} has uncommitted changes. Commit or stash them.`,
      ExitCode.blocked,
    );
  }
}

/** The folder of a new worktree. It must not be inside any repo. */
export function worktreeFolder(flow: FlowContext, branch: string): string {
  const { config, main, cli } = flow;
  const base = config.worktrees
    ? path.resolve(
        main,
        config.worktrees.replace(/^~(?=[\\/]|$)/, () => cli.home),
      )
    : path.join(path.dirname(main), "worktrees");
  const folder = path.join(base, path.basename(main), ...branch.split("/"));
  for (let dir = path.dirname(folder); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, ".git"))) {
      throw new CliError(
        `${folder} is inside the repo ${dir}. Set gitFlow.worktrees to another folder.`,
      );
    }
  }
  return folder;
}
