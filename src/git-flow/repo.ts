// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { devenvConfigSchema } from "../config/schema.js";
import { parseGithubRemote } from "../mode/detect.js";
import type {
  CliContext,
  FlowBranch,
  FlowContext,
  FlowType,
  GlobalOptions,
  Worktree,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** Runs a quick git command and returns its output, or throws with git's own message. */
export function git(flow: FlowContext, args: string[], cwd = flow.root): string {
  const result = flow.cli.exec("git", args, cwd);
  if (result.code !== 0) {
    throw new CliError(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

/** Whether a quick git command succeeds. */
export function gitOk(flow: FlowContext, args: string[], cwd = flow.root): boolean {
  return flow.cli.exec("git", args, cwd).code === 0;
}

/** Runs a git command that may take a while or run hooks, where a person can watch it. */
export function gitRun(flow: FlowContext, args: string[], cwd = flow.root): void {
  const code = flow.cli.run(["git", ...args], cwd);
  if (code !== 0) {
    throw new CliError(`git ${args.join(" ")} failed with exit code ${String(code)}.`);
  }
}

/** Reads what the Git Flow commands need to know about this repo. */
export function openFlow(cli: CliContext, options: GlobalOptions): FlowContext {
  const root = findRepoRoot(cli.cwd);
  const { config } = loadConfig(root);
  const flow: FlowContext = {
    cli,
    options,
    config: (config ?? devenvConfigSchema.parse({ name: "repo" })).gitFlow,
    root,
    main: root,
    hasRemote: false,
    hasGithub: false,
  };
  const common = git(flow, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const remote = cli.exec("git", ["remote", "get-url", "origin"], root);
  return {
    ...flow,
    main: path.dirname(path.normalize(common)),
    hasRemote: remote.code === 0,
    hasGithub:
      remote.code === 0 &&
      config?.github.mode !== "local-only" &&
      parseGithubRemote(remote.stdout) !== null,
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
  if (!name || name.startsWith("-") || !gitOk(flow, ["check-ref-format", "--branch", branch])) {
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
  const branch = git(flow, ["branch", "--show-current"]);
  if (!branch.startsWith(prefix)) {
    throw new CliError(`${branch || "This checkout"} is not a ${type} branch. Pass its name.`);
  }
  return flowBranch(flow, type, branch.slice(prefix.length));
}

/** Lists every checkout of the repo. */
export function worktrees(flow: FlowContext): Worktree[] {
  return git(flow, ["worktree", "list", "--porcelain"])
    .split(/\r?\n\r?\n/)
    .flatMap((block) => {
      const folder = /^worktree (.+)$/m.exec(block)?.[1];
      const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null;
      return folder ? [{ path: path.normalize(folder.trim()), branch }] : [];
    });
}

/** Refuses to go on when a checkout has work that is not committed. */
export function assertClean(flow: FlowContext, folder: string): void {
  if (git(flow, ["status", "--porcelain"], folder)) {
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
