// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { gh, openGithub, rest, restList } from "../github/client.js";
import type {
  CliContext,
  CommandResult,
  GithubRepo,
  GlobalOptions,
  IssueRequest,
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

/** `vk gh:issue:create` */
export function issueCreate(
  { title, bodyFile, label = [], assignee = [], milestone }: IssueRequest,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const body = readText(context, bodyFile);
  const repo = openGithub(context);
  const data = { title, labels: label, assignees: assignee, milestone: milestone ?? null };
  const plan = [`create the issue "${title}" in ${repo.owner}/${repo.repo}`];
  return perform(plan, data, context, options, confirm, () => {
    const args = ["issue", "create", "--title", title, "--body-file", "-"];
    const extra = [
      ...label.flatMap((name) => ["--label", name]),
      ...assignee.flatMap((login) => ["--assignee", login]),
      ...(milestone ? ["--milestone", milestone] : []),
    ];
    const url =
      gh(repo, [...args, ...extra], body)
        .split("\n")
        .at(-1)
        ?.trim() ?? "";
    const number = Number(/\/issues\/(\d+)$/.exec(url)?.[1]);
    if (!number) {
      throw new CliError(`gh did not say which issue it made: ${url}`);
    }
    const name = `${String(number)}-${slugify(title)}`;
    return {
      data: { number, url, name },
      text: [url, `Start with: vk gf:feature:start ${name}`],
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
  const repo = openGithub(context);
  const plan = [`comment on #${String(number)} in ${repo.owner}/${repo.repo}`];
  return perform(plan, { number }, context, options, confirm, () => {
    const path = `repos/${repo.owner}/${repo.repo}/issues/${String(number)}/comments`;
    const { html_url: url } = JSON.parse(rest(repo, "POST", path, { body })) as {
      html_url: string;
    };
    return { data: { url }, text: [url] };
  });
}

const milestoneSchema = z.object({
  number: z.int(),
  title: z.string(),
  description: z.string().nullable(),
  due_on: z.string().nullable(),
  html_url: z.string(),
});

const findMilestone = (repo: GithubRepo, name: string, title: string) =>
  restList(
    repo,
    `repos/${repo.owner}/${name}/milestones?state=all&per_page=100`,
    milestoneSchema,
  ).find((item) => item.title === title);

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
  const repo = openGithub(context);
  const known = findMilestone(repo, repo.repo, title);
  if (known) {
    return {
      data: { title, number: known.number, url: known.html_url, created: false },
      text: [`"${title}" is already there: ${known.html_url}`],
    };
  }
  const source = copyFrom ? findMilestone(repo, copyFrom, title) : undefined;
  if (copyFrom && !source) {
    throw new CliError(`${repo.owner}/${copyFrom} has no milestone "${title}".`);
  }
  const about = description ?? source?.description ?? null;
  const date = due ?? source?.due_on?.slice(0, 10) ?? null;
  const data = { title, description: about, due: date };
  const plan = [`create the milestone "${title}" in ${repo.owner}/${repo.repo}`];
  return perform(plan, data, context, options, confirm, () => {
    const answer = rest(repo, "POST", `repos/${repo.owner}/${repo.repo}/milestones`, {
      title,
      ...(about ? { description: about } : {}),
      // GitHub stores the day in its own time zone, so noon keeps the date.
      ...(date ? { due_on: `${date}T12:00:00Z` } : {}),
    });
    const made = milestoneSchema.parse(JSON.parse(answer));
    return {
      data: { number: made.number, url: made.html_url, created: true },
      text: [made.html_url],
    };
  });
}
