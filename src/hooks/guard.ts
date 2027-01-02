// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, VkConfig, HookName } from "../types/index.js";
import { createGit } from "../vcs/git.js";

/**
 * Holds the commit that `vk` itself pushes when it finishes a branch, which is the one allowed
 * way in. Everything a hook starts inherits it, so it must not open the way for other commits.
 */
export const FLOW_ENV = "VK_GIT_FLOW";

const blocked = (message: string): CliError => new CliError(message, ExitCode.blocked);
const isZero = (sha: string | undefined): boolean => /^0+$/.test(sha ?? "");

/** Refuses a commit made directly on a protected branch. */
function guardCommit(context: CliContext, root: string, branches: string[]): void {
  const vcs = createGit(context, root);
  const branch = vcs.currentBranch();
  if (!branches.includes(branch)) {
    return;
  }
  // The first commit of a repo has to land somewhere, and so does a merge with conflicts.
  if (vcs.isMerging() || !vcs.hasCommits()) {
    return;
  }
  throw blocked(`Do not commit to ${branch} directly. Start a branch: vk gf:feature:start <name>`);
}

/** What Git tells the hook about a push: the local name and commit, then those of the remote. */
const refsOf = (pushed: string): string[][] =>
  pushed
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter((words) => words.length >= 4);

/**
 * Whether a push brings nothing that still has to be checked: it only deletes, or it only adds
 * tags to commits that are on the main branch of the remote already.
 */
export function isChecked(
  context: CliContext,
  root: string,
  config: VkConfig | null,
  pushed: string,
): boolean {
  const refs = refsOf(pushed);
  const vcs = createGit(context, root);
  const main = config?.gitFlow.branches.main ?? "main";
  return (
    refs.length > 0 &&
    refs.every(
      ([, localSha = "", remoteRef = ""]) =>
        isZero(localSha) ||
        (remoteRef.startsWith("refs/tags/") &&
          vcs.hasRemoteBranch(main) &&
          vcs.contains(vcs.remoteBranch(main), localSha)),
    )
  );
}

/** The commits that a push brings. */
export const pushedCommits = (pushed: string): string[] =>
  refsOf(pushed).flatMap(([, sha = ""]) => (isZero(sha) ? [] : [sha]));

/** Refuses a push that changes or deletes a protected branch. Creating one is fine. */
function guardPush(context: CliContext, branches: string[], pushed: string): void {
  for (const [, localSha, remoteRef = "", remoteSha] of refsOf(pushed)) {
    if (localSha && localSha === context.env[FLOW_ENV]) {
      continue;
    }
    const branch = remoteRef.replace(/^refs\/heads\//, "");
    if (branches.includes(branch) && (isZero(localSha) || !isZero(remoteSha))) {
      throw blocked(`Do not push to ${branch} directly. Open a pull request instead.`);
    }
  }
}

/** Runs the guard of a hook. `commit-msg` has none. */
export function guard(
  hook: HookName,
  context: CliContext,
  root: string,
  config: VkConfig | null,
  pushed: string,
): void {
  const { main = "main", develop = "develop" } = config?.gitFlow.branches ?? {};
  if (hook === "pre-commit") {
    guardCommit(context, root, [main, develop]);
  } else if (hook === "pre-push") {
    guardPush(context, [main, develop], pushed);
  }
}
