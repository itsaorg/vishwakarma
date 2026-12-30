// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { allowed, NOTHING, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { gh } from "../github/client.js";
import { checkState, mergePull, openPulls, waitForChecks } from "../github/pulls.js";
import type { CommandResult, FlowContext } from "../types/index.js";
import { gitOk, gitRun } from "./repo.js";

/** `vk gf:release:backmerge`: brings main back into develop when develop takes no direct push. */
export async function backmerge(
  flow: FlowContext,
  { merge, admin }: { merge: boolean; admin: boolean },
  confirm: Confirm,
): Promise<CommandResult> {
  const { cli, root, options, hasGithub } = flow;
  const { main, develop } = flow.config.branches;
  if (!hasGithub) {
    throw new CliError("This repo has no GitHub remote. gf:release:finish already merges back.");
  }
  gitRun(flow, ["fetch", "--quiet", "origin"]);
  if (gitOk(flow, ["merge-base", "--is-ancestor", `origin/${main}`, `origin/${develop}`])) {
    return {
      data: { url: null, merged: false },
      text: [`${develop} already has everything from ${main}.`],
    };
  }
  const repo = { context: cli, root };
  const open = openPulls(repo, ["--head", main, "--base", develop])[0];
  const plan = [
    open ? `use ${open.url}` : `open a pull request from ${main} to ${develop}`,
    ...(merge ? ["wait for its checks", "merge it with a merge commit"] : []),
  ];
  if (options.dryRun) {
    return { data: { plan, dryRun: true }, text: plan.map((line) => `Would ${line}`) };
  }
  if (!(await allowed(`Go on: ${plan.join(", ")}?`, cli, options, confirm))) {
    return NOTHING;
  }
  const title = `chore(release): merge ${main} into ${develop}`;
  const body = `I merge \`${main}\` back into \`${develop}\`, so it has the released version and its tag.\n`;
  const create = ["pr", "create", "--head", main, "--base", develop, "--title", title];
  const url =
    open?.url ??
    gh(repo, [...create, "--body-file", "-"], body)
      .split("\n")
      .at(-1)
      ?.trim() ??
    "";
  if (merge) {
    const pull = await waitForChecks(repo, url);
    if (checkState(pull) === "failed") {
      throw new CliError(`${url} has a check that failed.`, ExitCode.blocked);
    }
    mergePull(repo, pull, admin);
  }
  return {
    data: { url, merged: merge, dryRun: false },
    text: [merge ? `Merged ${url}` : `Open: ${url}`],
  };
}
