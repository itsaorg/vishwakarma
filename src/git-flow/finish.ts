// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { FLOW_ENV } from "../hooks/guard.js";
import { gh } from "../github/client.js";
import { assertMergeable, mergePull, viewPull } from "../github/pulls.js";
import type { CommandResult, FlowBranch, FlowContext, MergeRequest } from "../types/index.js";
import { assertChangesets } from "./changeset.js";
import { issueOf, readIssue } from "./issue.js";
import { findPull } from "./publish.js";
import { assertClean, git, gitOk, gitRun, worktrees } from "./repo.js";

const isIn = (flow: FlowContext, commit: string, branch: string): boolean =>
  gitOk(flow, ["merge-base", "--is-ancestor", commit, branch]);

/** Whether a folder is the given one, or inside it, also when a link leads there. */
function contains(folder: string, child: string): boolean {
  const relative = path.relative(realpathSync.native(folder), realpathSync.native(child));
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Moves a local branch forward, in the checkout that has it if there is one. */
function advance(flow: FlowContext, branch: string, commit: string): void {
  const holder = worktrees(flow).find((item) => item.branch === branch);
  if (holder) {
    git(flow, ["merge", "--quiet", "--ff-only", commit], holder.path);
  } else if (isIn(flow, branch, commit)) {
    git(flow, ["branch", "--no-track", "--force", branch, commit]);
  } else {
    throw new CliError(`${branch} has commits of its own.`);
  }
}

/**
 * Merges a commit with a merge commit, in a throwaway checkout, so it works from any
 * worktree. With a remote the result is pushed, otherwise the local branch moves.
 */
function mergeInto(flow: FlowContext, target: string, source: string, message: string): void {
  const { hasRemote, cli } = flow;
  const base = hasRemote ? `origin/${target}` : target;
  if (isIn(flow, source, base)) {
    return;
  }
  const holder = worktrees(flow).find((item) => item.branch === target);
  if (!hasRemote && holder) {
    assertClean(flow, holder.path);
  }
  const parent = mkdtempSync(path.join(tmpdir(), "vk-merge-"));
  const folder = path.join(parent, "merge");
  try {
    git(flow, ["worktree", "add", "--quiet", "--detach", folder, base]);
    if (!gitOk(flow, ["merge", "--no-ff", "-m", message, source], folder)) {
      throw new CliError(
        `${source} does not merge into ${target} cleanly. Merge it by hand, then run this again.`,
        ExitCode.blocked,
      );
    }
    const commit = git(flow, ["rev-parse", "HEAD"], folder);
    if (hasRemote) {
      cli.env[FLOW_ENV] = commit;
      try {
        gitRun(flow, ["push", "origin", `${commit}:refs/heads/${target}`]);
      } catch {
        throw new CliError(
          `The merge into ${target} was not pushed: a hook stopped it, or origin refused it. ${
            target === flow.config.branches.develop
              ? "Run vk gf:release:backmerge"
              : "Open a pull request for it"
          }, then run this again.`,
          ExitCode.blocked,
        );
      } finally {
        Reflect.deleteProperty(cli.env, FLOW_ENV);
      }
    } else {
      advance(flow, target, commit);
    }
  } finally {
    gitOk(flow, ["worktree", "remove", "--force", folder]);
    rmSync(parent, { recursive: true, force: true });
  }
}

/** Merges the open pull request of a branch, when all of its commits were checked. */
function mergeOpen(flow: FlowContext, item: FlowBranch, url: string, request: MergeRequest): void {
  const repo = { context: flow.cli, root: flow.root };
  if (item.type === "release" || item.type === "hotfix") {
    assertChangesets(flow, item, item.target);
  }
  const pull = viewPull(repo, url);
  gitRun(flow, ["fetch", "--quiet", "origin"]);
  if (!isIn(flow, item.branch, pull.headRefOid)) {
    throw new CliError(`${item.branch} has commits that are not on origin.`, ExitCode.blocked);
  }
  assertMergeable(repo, pull, request);
  mergePull(repo, pull, request.admin);
}

/** Checks that the pull request is merged, and returns its merge commit. */
function mergedPull(flow: FlowContext, item: FlowBranch, request: MergeRequest): string {
  let pull = findPull(flow, item);
  if (pull?.state === "OPEN" && request.merge) {
    mergeOpen(flow, item, pull.url, request);
    pull = findPull(flow, item);
  }
  if (pull?.state !== "MERGED" || !pull.mergeCommit) {
    const what = pull ? `${pull.url} is not merged` : `${item.branch} has no pull request`;
    throw new CliError(`${what}. Finish it after the merge.`, ExitCode.blocked);
  }
  gitRun(flow, ["fetch", "--quiet", "origin"]);
  if (!isIn(flow, item.branch, pull.headRefOid)) {
    throw new CliError(`${item.branch} has commits that were not merged.`, ExitCode.blocked);
  }
  return pull.mergeCommit.oid;
}

/** Tags a release on the main branch. An existing tag must already point there. */
function tagRelease(flow: FlowContext, tag: string, commit: string): void {
  const existing = flow.cli.exec(
    "git",
    ["rev-parse", "-q", "--verify", `${tag}^{commit}`],
    flow.root,
  );
  if (existing.code !== 0) {
    git(flow, ["tag", "--annotate", "-m", tag, tag, commit]);
  } else if (existing.stdout.trim() !== git(flow, ["rev-parse", `${commit}^{commit}`])) {
    throw new CliError(`The tag ${tag} already exists on another commit.`, ExitCode.blocked);
  }
  if (flow.hasRemote) {
    gitRun(flow, ["push", "origin", `refs/tags/${tag}`]);
  }
}

/** Closes the issue. GitHub only does that for a merge into the default branch. */
function closeIssue(flow: FlowContext, issue: number): string[] {
  try {
    if (readIssue(flow, issue).state === "OPEN") {
      gh({ context: flow.cli, root: flow.root }, ["issue", "close", String(issue)]);
    }
    return [];
  } catch {
    return [`Issue #${String(issue)} could not be closed.`];
  }
}

/** Removes the branch and its worktree. The folder a person stands in is kept. */
function removeBranch(flow: FlowContext, { branch, target }: FlowBranch): string[] {
  const { cli, main, hasRemote } = flow;
  const notes: string[] = [];
  const holder = worktrees(flow).find((item) => item.branch === branch);
  if (holder) {
    const linked = path.relative(holder.path, main) !== "";
    if (linked && !contains(holder.path, cli.cwd)) {
      git(flow, ["worktree", "remove", holder.path], main);
    } else if (linked) {
      git(flow, ["switch", "--quiet", "--detach"], holder.path);
      notes.push(`Leave this folder, then run: git worktree remove "${holder.path}"`);
    } else if (worktrees(flow).some((item) => item.branch === target)) {
      git(flow, ["switch", "--quiet", "--detach"], holder.path);
    } else {
      git(flow, ["switch", "--quiet", target], holder.path);
    }
  }
  git(flow, ["branch", "-D", branch], main);
  if (hasRemote && gitOk(flow, ["ls-remote", "--exit-code", "--heads", "origin", branch], main)) {
    gitRun(flow, ["push", "origin", "--delete", branch], main);
  }
  return notes;
}

/**
 * `vk gf:<type>:finish`: on GitHub it cleans up after a merged pull request. Without GitHub
 * it merges first. A release or hotfix is also tagged and merged back into develop.
 */
export async function finishBranch(
  flow: FlowContext,
  item: FlowBranch,
  confirm: (message: string) => Promise<boolean>,
  request: MergeRequest = {},
): Promise<CommandResult> {
  const { cli, options, config, hasRemote, hasGithub } = flow;
  const { branch, target, type, name } = item;
  const { develop } = config.branches;
  const tag = type === "release" || type === "hotfix" ? config.tagPrefix + name : null;
  if (!gitOk(flow, ["show-ref", "--verify", "-q", `refs/heads/${branch}`])) {
    throw new CliError(`There is no local branch ${branch}.`);
  }
  const holder = worktrees(flow).find((entry) => entry.branch === branch);
  if (holder) {
    assertClean(flow, holder.path);
  }
  const issue = hasGithub ? issueOf(flow, item) : null;
  const plan = [
    hasGithub && !request.merge
      ? `check that the pull request to ${target} is merged`
      : `merge ${hasGithub ? "the pull request " : ""}into ${target}`,
    ...(tag ? [`tag ${tag}`, `merge ${target} back into ${develop}`] : []),
    ...(issue === null ? [] : [`close issue #${String(issue)}`]),
    `delete ${branch}${hasRemote ? " here and on origin" : ""}`,
  ];
  if (options.dryRun) {
    return {
      data: { branch, target, tag, plan, dryRun: true },
      text: plan.map((line) => `Would ${line}`),
    };
  }
  if (!options.yes) {
    if (!cli.interactive || options.json) {
      throw new CliError("Pass --yes to finish without a prompt, or --dry-run to see the steps.");
    }
    if (!(await confirm(`Finish ${branch}: ${plan.join(", ")}?`))) {
      return { data: { branch, target, tag, plan: [] }, text: ["Nothing was changed."] };
    }
  }

  let commit: string;
  if (hasGithub) {
    commit = mergedPull(flow, item, request);
  } else {
    if (hasRemote) {
      gitRun(flow, ["fetch", "--quiet", "origin"]);
    }
    mergeInto(flow, target, branch, `Merge branch '${branch}' into ${target}`);
    commit = git(flow, ["rev-parse", hasRemote ? `origin/${target}` : target]);
  }
  if (tag) {
    tagRelease(flow, tag, commit);
    mergeInto(flow, develop, tag, `Merge tag '${tag}' into ${develop}`);
  }
  const warnings: string[] = [];
  const local = [...new Set([target, develop])].filter((shared) =>
    gitOk(flow, ["show-ref", "--verify", "-q", `refs/heads/${shared}`]),
  );
  for (const shared of hasRemote ? local : []) {
    try {
      advance(flow, shared, `origin/${shared}`);
    } catch {
      warnings.push(`Your local ${shared} could not be moved to origin/${shared}.`);
    }
  }
  if (issue !== null) {
    warnings.push(...closeIssue(flow, issue));
  }
  const notes = removeBranch(flow, item);
  return {
    data: { branch, target, tag, plan, dryRun: false },
    text: [`Finished ${branch}${tag ? ` as ${tag}` : ""}.`, ...notes],
    warnings,
  };
}
