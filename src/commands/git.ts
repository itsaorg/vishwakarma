// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { allowed, NOTHING, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, CommandResult, FlowContext } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { createGit } from "../vcs/git.js";

const TEMPLATE = ".github/COMMIT_TEMPLATE/commit.txt";

/** The branch that is checked out. */
function current({ vcs }: FlowContext): string {
  const branch = vcs.currentBranch();
  if (!branch) {
    throw new CliError("No branch is checked out. Switch to one first.");
  }
  return branch;
}

/** Refuses to go on while tracked files have changes. New files are in nobody's way. */
function assertNoEdits({ vcs }: FlowContext): void {
  if (vcs.hasChanges("tracked")) {
    throw new CliError("Tracked files have changes. Commit or stash them.", ExitCode.blocked);
  }
}

/** The commit that is checked out. */
function head({ vcs }: FlowContext): string {
  const commit = vcs.resolve("HEAD");
  if (commit === null) {
    throw new CliError("This repo has no commit yet.");
  }
  return commit;
}

/** The version in `package.json`, and the tag that belongs to it. */
function packageTag(flow: FlowContext): string {
  const pkg = readJson(path.join(flow.root, "package.json"));
  const version = isRecord(pkg) ? pkg.version : undefined;
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+/.test(version)) {
    throw new CliError("package.json has no version.");
  }
  return flow.config.tagPrefix + version;
}

/** `vk git:setup` without a git repo, such as in a Docker build: there is nothing to set up. */
export function gitSetupOutside(context: CliContext): CommandResult | null {
  return createGit(context, context.cwd).isRepo()
    ? null
    : { data: { template: null }, text: ["This is not a git repo, so nothing was set up."] };
}

/** `vk git:setup` */
export function gitSetup(flow: FlowContext): CommandResult {
  const { dryRun } = flow.options;
  if (!existsSync(path.join(flow.root, TEMPLATE))) {
    return { data: { template: null }, text: [`This repo has no ${TEMPLATE}.`] };
  }
  const changed = flow.vcs.readSetting("commit.template", "repo") !== TEMPLATE;
  if (changed && !dryRun) {
    flow.vcs.saveSetting("commit.template", TEMPLATE);
  }
  const verb = dryRun ? "Would use" : "Now using";
  return {
    data: { template: TEMPLATE, changed, dryRun },
    text: [`${changed ? verb : "Already using"} ${TEMPLATE}`],
  };
}

/** `vk git:commit` */
export function gitCommit(
  flow: FlowContext,
  { all, message, file }: { all?: boolean; message?: string; file?: string },
): CommandResult {
  if ((message === undefined) === (file === undefined)) {
    throw new CliError("Pass the message with --message, or a file that holds it with --file.");
  }
  const { vcs } = flow;
  const { dryRun } = flow.options;
  if (all && !dryRun) {
    vcs.stageAll();
  }
  const files = all && dryRun ? vcs.changedFiles() : vcs.stagedFiles();
  if (files.length === 0) {
    throw new CliError("There is nothing to commit. Stage files, or pass --all.");
  }
  if (!dryRun) {
    const source = file ? { file: path.resolve(flow.cli.cwd, file) } : { text: message ?? "" };
    if (!vcs.commit(source)) {
      throw new CliError("Git made no commit. A hook may have refused it.");
    }
  }
  const commit = dryRun ? null : head(flow);
  return {
    data: { commit, files, dryRun },
    text: commit
      ? [`Committed ${commit.slice(0, 7)} with ${String(files.length)} files.`]
      : files.map((item) => `Would commit ${item}`),
  };
}

/** `vk git:pull` */
export function gitPull(flow: FlowContext): CommandResult {
  const branch = current(flow);
  const { dryRun } = flow.options;
  assertNoEdits(flow);
  if (!dryRun) {
    if (!flow.vcs.pull(branch)) {
      throw new CliError(
        `${branch} has commits that origin does not have, so it cannot move forward.`,
        ExitCode.blocked,
      );
    }
  }
  return {
    data: { branch, commit: head(flow), dryRun },
    text: [`${dryRun ? "Would move" : "Moved"} ${branch} to origin/${branch}`],
  };
}

/** `vk git:switch` */
export function gitSwitch(flow: FlowContext, branch: string): CommandResult {
  const { dryRun } = flow.options;
  if (!flow.vcs.hasBranch(branch)) {
    throw new CliError(`There is no local branch ${branch}. Start one with: vk gf:feature:start`);
  }
  assertNoEdits(flow);
  if (!dryRun) {
    flow.vcs.switchTo(branch);
  }
  return {
    data: { branch, dryRun },
    text: [`${dryRun ? "Would switch" : "Switched"} to ${branch}`],
  };
}

/** `vk git:sync:base` */
export function gitSyncBase(flow: FlowContext, given?: string): CommandResult {
  const { main, develop } = flow.config.branches;
  const { dryRun } = flow.options;
  const base = given ?? develop;
  const branch = current(flow);
  if ([base, main, develop].includes(branch)) {
    throw new CliError(`Run this on a branch of your own, not on ${branch}.`, ExitCode.blocked);
  }
  assertNoEdits(flow);
  if (!dryRun) {
    flow.vcs.fetch(base);
    if (!flow.vcs.mergeOpenly(flow.vcs.remoteBranch(base))) {
      throw new CliError(
        `origin/${base} does not merge cleanly. Solve the conflicts and commit, or run: git merge --abort`,
        ExitCode.blocked,
      );
    }
  }
  return {
    data: { branch, base, dryRun },
    text: [`${dryRun ? "Would merge" : "Merged"} origin/${base} into ${branch}`],
  };
}

/** `vk git:upstream:set` */
export function gitUpstream(flow: FlowContext, given?: string): CommandResult {
  const { vcs } = flow;
  const { dryRun } = flow.options;
  const branch = given ?? current(flow);
  if (!vcs.hasBranch(branch)) {
    throw new CliError(`There is no local branch ${branch}.`);
  }
  if (!dryRun) {
    vcs.fetch();
  }
  if (!vcs.hasRemoteBranch(branch)) {
    throw new CliError(`origin has no branch ${branch}. Publish it first.`);
  }
  if (!dryRun) {
    vcs.follow(branch);
  }
  const { ahead, behind } = vcs.distance(branch);
  return {
    data: { branch, ahead, behind, dryRun },
    text: [
      `${branch} ${dryRun ? "would follow" : "follows"} origin/${branch}: ${String(ahead)} ahead, ${String(behind)} behind`,
    ],
  };
}

/** `vk git:tag:version` */
export async function gitTagVersion(
  flow: FlowContext,
  { push = false, anyBranch = false }: { push?: boolean; anyBranch?: boolean },
  confirm: Confirm,
): Promise<CommandResult> {
  const { cli, options, config, vcs } = flow;
  const { main } = config.branches;
  const branch = current(flow);
  if (branch !== main && !anyBranch) {
    throw new CliError(
      `Tag a release on ${main}, not on ${branch}, or pass --any-branch.`,
      ExitCode.blocked,
    );
  }
  assertNoEdits(flow);
  const tag = packageTag(flow);
  const commit = head(flow);
  const known = vcs.tagCommit(tag);
  const exists = known !== null;
  if (exists && known !== commit) {
    throw new CliError(`The tag ${tag} already exists on another commit.`, ExitCode.blocked);
  }
  const plan = [...(exists ? [] : [`create ${tag}`]), ...(push ? [`push ${tag} to origin`] : [])];
  const data = { tag, commit, plan, dryRun: options.dryRun };
  if (options.dryRun) {
    return { data, text: plan.map((line) => `Would ${line}`) };
  }
  // A pushed tag usually starts a release, and that cannot be taken back.
  if (push && !(await allowed(`Go on: ${plan.join(", ")}?`, cli, options, confirm))) {
    return NOTHING;
  }
  if (!exists) {
    vcs.createTag(tag, `Release ${tag}`);
  }
  if (push) {
    vcs.pushTag(tag);
  }
  return {
    data,
    text: [plan.length > 0 ? `Done: ${plan.join(", ")}` : `${tag} already exists.`],
  };
}

/** `vk git:tag:verify` */
export function gitTagVerify(flow: FlowContext, given?: string): CommandResult {
  const tag = given ?? flow.cli.env.GITHUB_REF_NAME;
  if (!tag) {
    throw new CliError("Pass a tag, or set GITHUB_REF_NAME.");
  }
  const expected = packageTag(flow);
  if (tag !== expected) {
    throw new CliError(`${tag} does not match package.json, which needs ${expected}.`);
  }
  return { data: { tag }, text: [`${tag} matches package.json.`] };
}
