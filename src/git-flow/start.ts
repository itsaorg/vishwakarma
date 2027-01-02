// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { outdated } from "../npm/outdated.js";
import type { CommandResult, FlowBranch, FlowContext } from "../types/index.js";
import { compareVersions, maxVersion } from "../util/version.js";
import { issueInName, issueNumber, saveIssue } from "./issue.js";
import { assertClean, worktreeFolder } from "./repo.js";

/** Checks the issue of a new branch. `false` means that the branch has none on purpose. */
function checkIssue(flow: FlowContext, name: string, given?: string | false): number | null {
  if (given === false || !flow.host) {
    return null;
  }
  const wanted = given === undefined ? issueInName(name) : issueNumber(given);
  if (wanted !== null && flow.host.readIssue(wanted).state !== "OPEN") {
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
  const last = maxVersion(flow.vcs.tags(tagPrefix).map((tag) => tag.slice(tagPrefix.length)));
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
function addWorktree({ vcs }: FlowContext, branch: string, folder: string, from: string): void {
  try {
    vcs.addWorktree(folder, branch, from);
  } catch (error) {
    const tip = vcs.hasBranch(branch) ? vcs.resolve(branch) : null;
    // With the old commit, Git deletes the branch only while nobody has committed to it. A
    // branch that another process made in the meantime and checked out stays as well.
    const used = vcs.worktrees().some((item) => item.branch === branch);
    if (tip && !used && tip === vcs.resolve(from)) {
      vcs.deleteBranchAt(branch, tip);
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
  const { root, options, hasRemote, vcs } = flow;
  if (hasRemote && !options.dryRun) {
    vcs.fetch();
  }
  if (vcs.hasBranch(branch) || vcs.hasRemoteBranch(branch)) {
    throw new CliError(`${branch} already exists.`, ExitCode.blocked);
  }
  // The remote is what everybody shares, so it wins over a local branch that is behind.
  const from = vcs.hasRemoteBranch(base) ? vcs.remoteBranch(base) : base;
  if (vcs.resolve(from) === null) {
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
      vcs.switchToNew(branch, from);
    }
    if (issue !== null || issueFlag === false) {
      saveIssue(flow, branch, issue);
    }
  }
  return {
    data: { branch, base, issue, path: folder, worktree, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would start" : "Started"} ${branch} from ${from} in ${folder}`],
    warnings:
      flow.host && issue === null && issueFlag === undefined && ["release", "hotfix"].includes(type)
        ? [`${branch} has no issue. Name it with --issue <number>, or pass --no-issue.`]
        : [],
  };
}
