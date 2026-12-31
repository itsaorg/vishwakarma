// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CommandResult, FlowBranch, FlowContext, PublishRequest } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { assertChangesets } from "./changeset.js";
import { issueOf } from "./issue.js";

const labelsSchema = z.array(z.object({ name: z.string() }));

/** The label for a branch type, such as `🌟 Git Flow: Feature`, when the repo has one. */
function flowLabels({ root }: FlowContext, { type }: FlowBranch): string[] {
  const labels = labelsSchema.safeParse(readJson(path.join(root, ".github", "labels.json")));
  const suffix = `git flow: ${type}`;
  const found = labels.data?.find(({ name }) => name.toLowerCase().endsWith(suffix));
  return found ? [found.name] : [];
}

/** `vk gf:<type>:publish`: pushes the branch and opens its pull request. It never merges. */
export function publishBranch(
  flow: FlowContext,
  item: FlowBranch,
  request: PublishRequest,
): CommandResult {
  const { cli, options, hasRemote, host, vcs } = flow;
  const { branch, target } = item;
  if (!hasRemote) {
    throw new CliError("This repo has no origin remote to publish to.");
  }
  if (!vcs.hasBranch(branch)) {
    throw new CliError(`There is no local branch ${branch}.`);
  }
  const from = vcs.hasRemoteBranch(target) ? vcs.remoteBranch(target) : target;
  const [subject] = vcs.subjects(from, branch);
  if (!subject) {
    throw new CliError(`${branch} has no commits that ${target} does not have.`, ExitCode.blocked);
  }
  if (!request.allowNoChangeset) {
    assertChangesets(flow, item, from);
  }
  const number = host ? issueOf(flow, item) : null;
  const issue = !host || number === null ? null : host.readIssue(number);
  const text = request.bodyFile
    ? readFileSync(path.resolve(cli.cwd, request.bodyFile), "utf8")
    : "";
  const closes = `#${String(number)}`;
  const linked =
    !issue ||
    new RegExp(`(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\\s+${closes}\\b`, "i").test(text);
  const body = linked ? text : `${text.trimEnd()}\n\nCloses ${closes}\n`.trimStart();
  const title = request.title ?? /^# (.+)$/m.exec(text)?.[1]?.trim() ?? issue?.title ?? subject;
  const labels = [...new Set([...flowLabels(flow, item), ...(request.label ?? [])])];
  const assignees = [...new Set([...(issue?.assignees ?? []), ...(request.assignee ?? [])])];
  if (options.dryRun) {
    return {
      data: { branch, target, title, issue: number, labels, assignees, url: null, dryRun: true },
      text: [
        `Would push ${branch}`,
        ...(host ? [`Would open a pull request to ${target}: ${title}`] : []),
      ],
    };
  }
  vcs.publish(branch);
  let url: string | null = null;
  if (host) {
    const pull = host.lastPull(branch, target);
    url = pull?.state === "open" ? pull.url : null;
    if (!url) {
      const { draft = false } = request;
      try {
        url = host.createPull({
          head: branch,
          base: target,
          title,
          body,
          draft,
          labels,
          assignees,
        });
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        throw new CliError(`${branch} was pushed, but it has no pull request: ${why}`);
      }
    }
  }
  return {
    data: { branch, target, title, issue: number, labels, assignees, url, dryRun: false },
    text: [`Pushed ${branch}`, ...(url ? [url] : [])],
  };
}
