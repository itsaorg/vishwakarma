// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { FLOW_ENV } from "../hooks/guard.js";
import { assertMergeable } from "../code-host/pulls.js";
import type { CodeHost } from "../code-host/code-host.js";
import type {
  CommandResult,
  FlowBranch,
  FlowContext,
  FlowType,
  MergeRequest,
} from "../types/index.js";
import type { VersionControl } from "../vcs/version-control.js";
import { assertChangesets } from "./changeset.js";
import { issueOf } from "./issue.js";
import { backmerge } from "./backmerge.js";
import { assertClean } from "./repo.js";
import { tagWorkflows } from "./tag-workflows.js";

const isTagged = (type: FlowType): boolean => type === "release" || type === "hotfix";

/** The commit that is checked out. */
function headOf(vcs: VersionControl): string {
  const commit = vcs.resolve("HEAD");
  if (commit === null) {
    throw new CliError(`${vcs.folder} has no commit yet.`);
  }
  return commit;
}

/** Whether a folder is the given one, or inside it, also when a link leads there. */
function contains(folder: string, child: string): boolean {
  const relative = path.relative(realpathSync.native(folder), realpathSync.native(child));
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Moves a local branch forward, in the checkout that has it if there is one. */
function advance({ vcs }: FlowContext, branch: string, commit: string): void {
  const holder = vcs.worktrees().find((item) => item.branch === branch);
  if (holder) {
    vcs.at(holder.path).fastForward(commit);
  } else if (vcs.contains(commit, branch)) {
    vcs.moveBranch(branch, commit);
  } else {
    throw new CliError(`${branch} has commits of its own.`);
  }
}

/**
 * Merges a commit with a merge commit, in a throwaway checkout, so it works from any
 * worktree. With a remote the result is pushed, otherwise the local branch moves. False when the
 * remote, or a hook, refused the push.
 */
function mergeInto(flow: FlowContext, target: string, source: string, message: string): boolean {
  const { hasRemote, cli, vcs } = flow;
  const base = hasRemote ? vcs.remoteBranch(target) : target;
  if (vcs.contains(base, source)) {
    return true;
  }
  const holder = vcs.worktrees().find((item) => item.branch === target);
  if (!hasRemote && holder) {
    assertClean(flow, holder.path);
  }
  const parent = mkdtempSync(path.join(tmpdir(), "vk-merge-"));
  const folder = path.join(parent, "merge");
  try {
    vcs.addDetachedWorktree(folder, base);
    const checkout = vcs.at(folder);
    if (!checkout.merge(source, message)) {
      throw new CliError(
        `${source} does not merge into ${target} cleanly. Merge it on a branch from ${target}, open a pull request for it, then run this again.`,
        ExitCode.blocked,
      );
    }
    const commit = headOf(checkout);
    if (hasRemote) {
      cli.env[FLOW_ENV] = commit;
      try {
        vcs.pushCommit(commit, target);
      } catch {
        return false;
      } finally {
        Reflect.deleteProperty(cli.env, FLOW_ENV);
      }
    } else {
      advance(flow, target, commit);
    }
    return true;
  } finally {
    vcs.dropWorktree(folder);
    rmSync(parent, { recursive: true, force: true });
  }
}

/** Merges the open pull request of a branch, when all of its commits were checked. */
function mergeOpen(
  flow: FlowContext,
  host: CodeHost,
  item: FlowBranch,
  url: string,
  request: MergeRequest,
): void {
  if (item.type === "release" || item.type === "hotfix") {
    assertChangesets(flow, item, item.target);
  }
  const pull = host.readPull(url);
  flow.vcs.fetch();
  if (!flow.vcs.contains(pull.headCommit, item.branch)) {
    throw new CliError(`${item.branch} has commits that are not on origin.`, ExitCode.blocked);
  }
  assertMergeable(flow.root, pull, request);
  host.mergePull(pull, request.admin);
}

/** Checks that the pull request is merged, and returns its merge commit. */
function mergedPull(
  flow: FlowContext,
  host: CodeHost,
  item: FlowBranch,
  request: MergeRequest,
): string {
  let pull = host.lastPull(item.branch, item.target);
  if (pull?.state === "open" && request.merge) {
    mergeOpen(flow, host, item, pull.url, request);
    pull = host.lastPull(item.branch, item.target);
  }
  if (pull?.state !== "merged" || !pull.mergeCommit) {
    const what = pull ? `${pull.url} is not merged` : `${item.branch} has no pull request`;
    throw new CliError(`${what}. Finish it after the merge.`, ExitCode.blocked);
  }
  flow.vcs.fetch();
  if (!flow.vcs.contains(pull.headCommit, item.branch)) {
    throw new CliError(`${item.branch} has commits that were not merged.`, ExitCode.blocked);
  }
  return pull.mergeCommit;
}

/** Tags a release on the main branch. An existing tag must already point there. */
function tagRelease({ vcs, hasRemote }: FlowContext, tag: string, commit: string): void {
  const existing = vcs.tagCommit(tag);
  if (existing === null) {
    vcs.createTag(tag, tag, commit);
  } else if (existing !== vcs.resolve(commit)) {
    throw new CliError(`The tag ${tag} already exists on another commit.`, ExitCode.blocked);
  }
  if (hasRemote) {
    vcs.pushTag(tag);
  }
}

/** Brings a release back into develop: directly, or with a pull request where that is the rule. */
async function mergeBack(
  flow: FlowContext,
  tag: string,
  confirm: Confirm,
  { admin = false }: MergeRequest,
): Promise<string[]> {
  const { develop } = flow.config.branches;
  if (mergeInto(flow, develop, tag, `Merge tag '${tag}' into ${develop}`)) {
    return [];
  }
  if (!flow.host) {
    throw new CliError(
      `The merge into ${develop} was not pushed: a hook stopped it, or origin refused it. Open a pull request for it, then run this again.`,
      ExitCode.blocked,
    );
  }
  flow.cli.progress?.(`${develop} takes no direct push, so ${tag} goes there with a pull request.`);
  const sure = { ...flow, options: { ...flow.options, yes: true } };
  const { text } = await backmerge(sure, { merge: true, admin }, confirm);
  flow.vcs.fetch();
  return text;
}

/** The release branches that somebody works on now. */
const openReleases = ({ vcs, config, hasRemote }: FlowContext): string[] =>
  hasRemote ? vcs.remoteBranches(config.prefixes.release) : [];

/** Gives a hotfix to the releases that are on their way. Returns what a person has to do. */
function mergeIntoReleases(flow: FlowContext, tag: string): string[] {
  return openReleases(flow).flatMap((release) => {
    try {
      if (mergeInto(flow, release, tag, `Merge tag '${tag}' into ${release}`)) {
        return [];
      }
    } catch {
      // A release that has its version already changed the same lines. That is the normal case.
    }
    return [`${release} does not have ${tag} yet. Merge ${tag} into it before you publish it.`];
  });
}

/** What finishing a branch does, in order. */
export function finishPlan(flow: FlowContext, item: FlowBranch, request: MergeRequest): string[] {
  const { root, config, hasRemote, host } = flow;
  const { branch, target, type, name } = item;
  const { develop } = config.branches;
  const workflows = hasRemote ? tagWorkflows(root) : [];
  const starts = workflows.length > 0 ? `, which starts ${workflows.join(" and ")}` : "";
  const issue = host ? issueOf(flow, item) : null;
  return [
    host && !request.merge
      ? `check that the pull request to ${target} is merged`
      : `merge ${host ? "the pull request " : ""}into ${target}`,
    ...(isTagged(type)
      ? [
          `${hasRemote ? "push the tag" : "tag"} ${config.tagPrefix}${name}${starts}`,
          `merge ${target} back into ${develop}`,
        ]
      : []),
    ...(type === "hotfix" ? openReleases(flow).map((release) => `merge it into ${release}`) : []),
    ...(issue === null ? [] : [`close issue #${String(issue)}`]),
    `delete ${branch}${hasRemote ? " here and on origin" : ""}`,
  ];
}

/** Closes the issue. GitHub only does that for a merge into the default branch. */
function closeIssue(host: CodeHost, issue: number): string[] {
  try {
    if (host.readIssue(issue).state === "OPEN") {
      host.closeIssue(issue);
    }
    return [];
  } catch {
    return [`Issue #${String(issue)} could not be closed.`];
  }
}

/** Removes the branch and its worktree. The folder a person stands in is kept. */
function removeBranch(flow: FlowContext, { branch, target }: FlowBranch): string[] {
  const { cli, main, hasRemote } = flow;
  // The folder of the branch may go away, so everything runs in the main checkout.
  const vcs = flow.vcs.at(main);
  const notes: string[] = [];
  const holder = vcs.worktrees().find((item) => item.branch === branch);
  if (holder) {
    const checkout = vcs.at(holder.path);
    const linked = path.relative(holder.path, main) !== "";
    if (linked && !contains(holder.path, cli.cwd)) {
      vcs.removeWorktree(holder.path);
    } else if (linked) {
      checkout.detach();
      notes.push(`Leave this folder, then run: git worktree remove "${holder.path}"`);
    } else if (vcs.worktrees().some((item) => item.branch === target)) {
      checkout.detach();
    } else {
      checkout.switchTo(target);
    }
  }
  vcs.deleteBranch(branch);
  if (hasRemote && vcs.isOnRemote(branch)) {
    vcs.deleteRemoteBranch(branch);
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
  confirm: Confirm,
  request: MergeRequest = {},
): Promise<CommandResult> {
  const { cli, options, config, hasRemote, host, vcs } = flow;
  const { branch, target, type, name } = item;
  const { develop } = config.branches;
  const tag = isTagged(type) ? config.tagPrefix + name : null;
  if (!vcs.hasBranch(branch)) {
    throw new CliError(`There is no local branch ${branch}.`);
  }
  const holder = vcs.worktrees().find((entry) => entry.branch === branch);
  if (holder) {
    assertClean(flow, holder.path);
  }
  const issue = host ? issueOf(flow, item) : null;
  const plan = finishPlan(flow, item, request);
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
  if (host) {
    commit = mergedPull(flow, host, item, request);
  } else {
    if (hasRemote) {
      vcs.fetch();
    }
    if (!mergeInto(flow, target, branch, `Merge branch '${branch}' into ${target}`)) {
      throw new CliError(
        `The merge into ${target} was not pushed: a hook stopped it, or origin refused it. Open a pull request for it, then run this again.`,
        ExitCode.blocked,
      );
    }
    const merged = hasRemote ? vcs.remoteBranch(target) : target;
    commit = vcs.resolve(merged) ?? merged;
  }
  const done: string[] = [];
  const warnings: string[] = [];
  if (tag) {
    tagRelease(flow, tag, commit);
    done.push(...(await mergeBack(flow, tag, confirm, request)));
    warnings.push(...(type === "hotfix" ? mergeIntoReleases(flow, tag) : []));
  }
  const local = [...new Set([target, develop])].filter((shared) => vcs.hasBranch(shared));
  for (const shared of hasRemote ? local : []) {
    try {
      advance(flow, shared, vcs.remoteBranch(shared));
    } catch {
      warnings.push(`Your local ${shared} could not be moved to origin/${shared}.`);
    }
  }
  if (host && issue !== null) {
    warnings.push(...closeIssue(host, issue));
  }
  const notes = removeBranch(flow, item);
  return {
    data: { branch, target, tag, plan, dryRun: false },
    text: [...done, `Finished ${branch}${tag ? ` as ${tag}` : ""}.`, ...notes],
    warnings,
  };
}
