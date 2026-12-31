// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { allowed, NOTHING, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { waitForChecks } from "../code-host/pulls.js";
import type { CommandResult, FlowContext } from "../types/index.js";

/** `vk gf:release:backmerge`: brings main back into develop when develop takes no direct push. */
export async function backmerge(
  flow: FlowContext,
  { merge, admin }: { merge: boolean; admin: boolean },
  confirm: Confirm,
): Promise<CommandResult> {
  const { cli, options, host, vcs } = flow;
  const { main, develop } = flow.config.branches;
  if (!host) {
    throw new CliError("This repo has no GitHub remote. gf:release:finish already merges back.");
  }
  vcs.fetch();
  if (vcs.contains(vcs.remoteBranch(develop), vcs.remoteBranch(main))) {
    return {
      data: { url: null, merged: false },
      text: [`${develop} already has everything from ${main}.`],
    };
  }
  const [open] = host.openPulls({ head: main, base: develop });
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
  const url = open?.url ?? host.createPull({ head: main, base: develop, title, body });
  if (merge) {
    const pull = await waitForChecks(host, cli, url);
    if (pull.checkState === "failed") {
      throw new CliError(`${url} has a check that failed.`, ExitCode.blocked);
    }
    host.mergePull(pull, admin);
  }
  return {
    data: { url, merged: merge, dryRun: false },
    text: [merge ? `Merged ${url}` : `Open: ${url}`],
  };
}
