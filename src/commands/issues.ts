// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { openHost } from "../github/host.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  IssueRequest,
  Milestone,
  MilestoneRequest,
} from "../types/index.js";
import { positive, readText } from "../util/arguments.js";

const MAX_SLUG = 50;

/** Turns `✨ FR: Add login` into `add-login`, for the name of a branch. */
export function slugify(title: string): string {
  const words = title
    .replace(/^[^\p{L}\p{N}]*(?:fr|feat|bug|chore|docs|sec|fix|hotfix)\s*:\s*/iu, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let slug = words.shift()?.slice(0, MAX_SLUG) ?? "issue";
  for (const word of words) {
    if (slug.length + 1 + word.length > MAX_SLUG) {
      break;
    }
    slug += `-${word}`;
  }
  return slug;
}

/** Whether an issue is about something broken, by its title or its labels. */
const isBug = (title: string, labels: string[]): boolean =>
  /^[^\p{L}\p{N}]*(?:bug|fix|hotfix)\s*:/iu.test(title) ||
  labels.some((label) => /\bbug\b/i.test(label));

/** `vk gh:issue:create` */
export function issueCreate(
  { title, bodyFile, label = [], assignee = [], milestone }: IssueRequest,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const body = readText(context, bodyFile);
  const host = openHost(context);
  const data = { title, labels: label, assignees: assignee, milestone: milestone ?? null };
  const plan = [`create the issue "${title}" in ${host.name}`];
  return perform(plan, data, context, options, confirm, () => {
    const { number, url } = host.createIssue({
      title,
      body,
      labels: label,
      assignees: assignee,
      milestone,
    });
    const name = `${String(number)}-${slugify(title)}`;
    const bug = isBug(title, label);
    const start = `vk gf:${bug ? "bugfix" : "feature"}:start ${name}`;
    const urgent = `vk gf:hotfix:start <version> --issue ${String(number)}`;
    return {
      data: { number, url, name, start },
      text: [
        url,
        `Start with: ${start}`,
        ...(bug ? [`Or, when a released version needs it now: ${urgent}`] : []),
      ],
    };
  });
}

/** `vk gh:comment:create` */
export function commentCreate(
  text: string,
  { bodyFile }: { bodyFile: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const number = positive(text);
  const body = readText(context, bodyFile);
  const host = openHost(context);
  const plan = [`comment on #${String(number)} in ${host.name}`];
  return perform(plan, { number }, context, options, confirm, () => {
    const url = host.comment(number, body);
    return { data: { url }, text: [url] };
  });
}

/** `vk gh:milestone:ensure`: creates a milestone once, so it can run again. */
export async function milestoneEnsure(
  title: string,
  { description, due, copyFrom }: MilestoneRequest,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const isDate = (text: string): boolean =>
    /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));
  if (due && !isDate(due)) {
    throw new CliError(`"${due}" is not a date. Use 2027-01-31.`);
  }
  const host = openHost(context);
  const find = (repo?: string): Milestone | undefined =>
    host.milestones("all", repo).find((item) => item.title === title);
  const known = find();
  if (known) {
    return {
      data: { title, number: known.number, url: known.url, created: false },
      text: [`"${title}" is already there: ${known.url}`],
    };
  }
  const source = copyFrom ? find(copyFrom) : undefined;
  if (copyFrom && !source) {
    throw new CliError(`${host.owner}/${copyFrom} has no milestone "${title}".`);
  }
  const about = description ?? source?.description ?? null;
  const date = due ?? source?.due ?? null;
  const data = { title, description: about, due: date };
  const plan = [`create the milestone "${title}" in ${host.name}`];
  return perform(plan, data, context, options, confirm, () => {
    const made = host.createMilestone(title, about, date);
    return {
      data: { number: made.number, url: made.url, created: true },
      text: [made.url],
    };
  });
}
