// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { outdated } from "../npm/outdated.js";
import type { CommandResult, FlowBranch, FlowContext } from "../types/index.js";
import { compareVersions, maxVersion } from "../util/version.js";
import { issueInName, issueNumber, readIssue, saveIssue } from "./issue.js";
import { assertClean, git, gitOk, gitRun, worktreeFolder, worktrees } from "./repo.js";

/** Checks the issue of a new branch. `false` means that the branch has none on purpose. */
function checkIssue(flow: FlowContext, name: string, given?: string | false): number | null {
  if (given === false || !flow.hasGithub) {
    return null;
  }
  const wanted = given === undefined ? issueInName(name) : issueNumber(given);
  if (wanted !== null && readIssue(flow, wanted).state !== "OPEN") {
    throw new CliError(
      `Issue #${String(wanted)} is closed. Pass another one with --issue, or --no-issue.`,
      ExitCode.blocked,
    );
  }
  return wanted;
}

/** Refuses a version that is not above every released one. */
function assertNewVersion(flow: FlowContext, version: string): void {
  const { tagPrefix } = flow.config;
  const tags = git(flow, ["tag", "--list", `${tagPrefix}*`]).split("\n");
  const last = maxVersion(tags.map((tag) => tag.slice(tagPrefix.length)));
  if (last && compareVersions(version, last) <= 0) {
    throw new CliError(`${version} is not above ${last}, the last release.`, ExitCode.blocked);
  }
}

/** Refuses a release with dependencies that Dependabot would still update. */
function assertUpToDate({ cli, root }: FlowContext): void {
  if (!existsSync(path.join(root, "package-lock.json"))) {
    return;
  }
  const debt = outdated(cli, root).filter((item) => item.debt);
  if (debt.length > 0) {
    throw new CliError(
      `These dependencies are behind: ${debt.map(({ name }) => name).join(", ")}. Update them on their own branch first, or pass --allow-outdated.`,
      ExitCode.blocked,
    );
  }
}

/**
 * Makes the worktree of a new branch. Git makes the branch first, so without this a folder that
 * cannot be made would leave a branch behind, and the next try would be refused.
 */
function addWorktree(flow: FlowContext, branch: string, folder: string, from: string): void {
  try {
    git(flow, ["worktree", "add", "--quiet", "--no-track", "-b", branch, folder, from]);
  } catch (error) {
    const ref = `refs/heads/${branch}`;
    const tip = flow.cli.exec("git", ["rev-parse", "--verify", "-q", ref], flow.root).stdout.trim();
    // With the old value, Git deletes the branch only while nobody has committed to it. A
    // branch that another process made in the meantime and checked out stays as well.
    const used = worktrees(flow).some((item) => item.branch === branch);
    if (tip && !used && tip === git(flow, ["rev-parse", `${from}^{commit}`])) {
      flow.cli.exec("git", ["update-ref", "-d", ref, tip], flow.root);
    }
    throw error;
  }
}

/** `vk gf:<type>:start`: a new branch, in this checkout or in its own worktree. */
export function startBranch(
  flow: FlowContext,
  { branch, base, name, type }: FlowBranch,
  worktree: boolean,
  issueFlag?: string | false,
  allowOutdated = false,
): CommandResult {
  const { root, options, hasRemote } = flow;
  const remoteBase = `refs/remotes/origin/${base}`;
  if (hasRemote && !options.dryRun) {
    gitRun(flow, ["fetch", "--quiet", "origin"]);
  }
  if (
    gitOk(flow, ["show-ref", "--verify", "-q", `refs/heads/${branch}`]) ||
    gitOk(flow, ["show-ref", "--verify", "-q", `refs/remotes/origin/${branch}`])
  ) {
    throw new CliError(`${branch} already exists.`, ExitCode.blocked);
  }
  // The remote is what everybody shares, so it wins over a local branch that is behind.
  const from = gitOk(flow, ["show-ref", "--verify", "-q", remoteBase]) ? `origin/${base}` : base;
  if (!gitOk(flow, ["rev-parse", "--verify", "-q", `${from}^{commit}`])) {
    throw new CliError(`There is no ${base} to start from.`);
  }
  if (type === "release" || type === "hotfix") {
    assertNewVersion(flow, name);
  }
  if (type === "release" && !allowOutdated) {
    assertUpToDate(flow);
  }
  const issue = checkIssue(flow, name, issueFlag);
  const folder = worktree ? worktreeFolder(flow, branch) : root;
  if (!worktree) {
    assertClean(flow, root);
  }
  if (!options.dryRun) {
    if (worktree) {
      addWorktree(flow, branch, folder, from);
    } else {
      git(flow, ["switch", "--quiet", "--no-track", "-c", branch, from]);
    }
    if (issue !== null || issueFlag === false) {
      saveIssue(flow, branch, issue);
    }
  }
  return {
    data: { branch, base, issue, path: folder, worktree, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would start" : "Started"} ${branch} from ${from} in ${folder}`],
  };
}
