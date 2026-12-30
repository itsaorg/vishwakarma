// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, VkConfig, HookName } from "../types/index.js";

/**
 * Holds the commit that `vk` itself pushes when it finishes a branch, which is the one allowed
 * way in. Everything a hook starts inherits it, so it must not open the way for other commits.
 */
export const FLOW_ENV = "VK_GIT_FLOW";

const blocked = (message: string): CliError => new CliError(message, ExitCode.blocked);
const isZero = (sha: string | undefined): boolean => /^0+$/.test(sha ?? "");

/** Refuses a commit made directly on a protected branch. */
function guardCommit(context: CliContext, root: string, branches: string[]): void {
  const git = (...args: string[]) => context.exec("git", args, root);
  const branch = git("symbolic-ref", "--short", "-q", "HEAD").stdout.trim();
  if (!branches.includes(branch)) {
    return;
  }
  // The first commit of a repo has to land somewhere, and so does a merge with conflicts.
  const merge = git("rev-parse", "--git-path", "MERGE_HEAD").stdout.trim();
  const isMerge = merge !== "" && existsSync(path.resolve(root, merge));
  if (isMerge || git("rev-parse", "--verify", "-q", "HEAD").code !== 0) {
    return;
  }
  throw blocked(`Do not commit to ${branch} directly. Start a branch: vk gf:feature:start <name>`);
}

/** Refuses a push that changes or deletes a protected branch. Creating one is fine. */
function guardPush(context: CliContext, branches: string[]): void {
  for (const line of context.stdin().split("\n")) {
    const [, localSha, remoteRef = "", remoteSha] = line.trim().split(/\s+/);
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
): void {
  const { main = "main", develop = "develop" } = config?.gitFlow.branches ?? {};
  if (hook === "pre-commit") {
    guardCommit(context, root, [main, develop]);
  } else if (hook === "pre-push") {
    guardPush(context, [main, develop]);
  }
}
