// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CommandResult, FlowBranch, FlowContext } from "../types/index.js";
import { assertClean, git, gitOk, gitRun, worktreeFolder } from "./repo.js";

/** `vk gf:<type>:start`: a new branch, in this checkout or in its own worktree. */
export function startBranch(
  flow: FlowContext,
  { branch, base }: FlowBranch,
  worktree: boolean,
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
    throw new CliError(`There is no ${base} branch to start from.`);
  }
  const folder = worktree ? worktreeFolder(flow, branch) : root;
  if (!worktree) {
    assertClean(flow, root);
  }
  if (!options.dryRun) {
    if (worktree) {
      git(flow, ["worktree", "add", "--quiet", "--no-track", "-b", branch, folder, from]);
    } else {
      git(flow, ["switch", "--quiet", "--no-track", "-c", branch, from]);
    }
  }
  return {
    data: { branch, base, path: folder, worktree, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would start" : "Started"} ${branch} from ${from} in ${folder}`],
  };
}
