// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CommandResult, FlowBranch, FlowContext } from "../types/index.js";
import { git, gitOk, gitRun } from "./repo.js";

const pullsSchema = z.array(
  z.object({
    url: z.string(),
    state: z.enum(["OPEN", "MERGED", "CLOSED"]),
    headRefOid: z.string(),
    mergeCommit: z.object({ oid: z.string() }).nullable(),
  }),
);

/** The newest pull request of a branch, or null. */
export function findPull(
  { cli, root }: FlowContext,
  { branch, target }: FlowBranch,
): z.infer<typeof pullsSchema>[number] | null {
  const fields = "url,state,headRefOid,mergeCommit";
  const args = ["pr", "list", "--head", branch, "--base", target, "--state", "all"];
  const result = cli.exec("gh", [...args, "--limit", "1", "--json", fields], root);
  if (result.code !== 0) {
    throw new CliError("gh could not read the pull requests. Check with: gh auth status");
  }
  return pullsSchema.parse(JSON.parse(result.stdout))[0] ?? null;
}

/** `vk gf:<type>:publish`: pushes the branch and opens its pull request. It never merges. */
export function publishBranch(
  flow: FlowContext,
  item: FlowBranch,
  request: { title?: string; bodyFile?: string; draft?: boolean },
): CommandResult {
  const { cli, root, options, hasRemote, hasGithub } = flow;
  const { branch, target } = item;
  if (!hasRemote) {
    throw new CliError("This repo has no origin remote to publish to.");
  }
  if (!gitOk(flow, ["show-ref", "--verify", "-q", `refs/heads/${branch}`])) {
    throw new CliError(`There is no local branch ${branch}.`);
  }
  const remote = `refs/remotes/origin/${target}`;
  const from = gitOk(flow, ["show-ref", "--verify", "-q", remote]) ? `origin/${target}` : target;
  const subjects = git(flow, ["log", "--reverse", "--format=%s", `${from}..${branch}`]);
  if (!subjects) {
    throw new CliError(`${branch} has no commits that ${target} does not have.`, ExitCode.blocked);
  }
  const title = request.title ?? subjects.split("\n")[0] ?? branch;
  const body = request.bodyFile
    ? readFileSync(path.resolve(cli.cwd, request.bodyFile), "utf8")
    : "";
  if (options.dryRun) {
    return {
      data: { branch, target, title, url: null, dryRun: true },
      text: [
        `Would push ${branch}`,
        ...(hasGithub ? [`Would open a pull request to ${target}: ${title}`] : []),
      ],
    };
  }
  gitRun(flow, ["push", "--set-upstream", "origin", branch]);
  let url: string | null = null;
  if (hasGithub) {
    const pull = findPull(flow, item);
    url = pull?.state === "OPEN" ? pull.url : null;
    if (!url) {
      const args = ["pr", "create", "--head", branch, "--base", target, "--title", title];
      const draft = request.draft ? ["--draft"] : [];
      const made = cli.exec("gh", [...args, "--body-file", "-", ...draft], root, body);
      if (made.code !== 0) {
        throw new CliError(
          `${branch} was pushed, but gh made no pull request: ${made.stderr.trim()}`,
        );
      }
      url = made.stdout.trim().split("\n").at(-1) ?? null;
    }
  }
  return {
    data: { branch, target, title, url, dryRun: false },
    text: [`Pushed ${branch}`, ...(url ? [url] : [])],
  };
}
