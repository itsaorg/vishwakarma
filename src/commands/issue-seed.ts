// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import type { CodeHost } from "../code-host/code-host.js";
import { openGithub } from "../github/client.js";
import { createGithubHost } from "../github/host.js";
import { openFields, place, resolveFields } from "../github/seed.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";

const metaSchema = z.strictObject({
  title: z.string().trim().min(1),
  labels: z.array(z.string()).default([]),
  assignees: z.array(z.string()).default([]),
  milestone: z.string().optional(),
  fields: z.record(z.string(), z.string()).default({}),
});

/** Reads one issue file: JSON between two `---` lines, then the text. */
export function parseIssueFile(text: string, file: string) {
  const match = /^\uFEFF?---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n"));
  if (!match) {
    throw new CliError(`${file} must start with JSON between two --- lines.`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(match[1] ?? "");
  } catch {
    throw new CliError(`${file} has no valid JSON between its --- lines.`);
  }
  const meta = metaSchema.safeParse(raw);
  if (!meta.success) {
    const [issue] = meta.error.issues;
    throw new CliError(`${file}: ${issue?.path.join(".") ?? ""} ${issue?.message ?? ""}`);
  }
  const body = (match[2] ?? "").trim();
  if (!body) {
    throw new CliError(`${file} has no text.`);
  }
  return { ...meta.data, file, body };
}
type IssueFile = ReturnType<typeof parseIssueFile>;

/** Reads every issue file of a folder, in the order of their names. */
function readFolder({ cwd }: CliContext, dir: string): IssueFile[] {
  const folder = path.resolve(cwd, dir);
  let names: string[];
  try {
    names = readdirSync(folder).filter((name) => name.endsWith(".md"));
  } catch {
    throw new CliError(`Could not read the folder ${dir}.`);
  }
  if (names.length === 0) {
    throw new CliError(`${dir} has no .md files.`);
  }
  const issues = names
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => parseIssueFile(readFileSync(path.join(folder, name), "utf8"), name));
  const titles = new Set<string>();
  for (const { title, file } of issues) {
    if (titles.has(title)) {
      throw new CliError(`${file} has the same title as another file: ${title}`);
    }
    titles.add(title);
  }
  return issues;
}

/** Refuses labels and milestones the repo does not have, before the first issue exists. */
function assertKnown(host: CodeHost, issues: IssueFile[]): void {
  const labels = host.labels();
  const milestones = issues.some(({ milestone }) => milestone) ? host.milestones("open") : [];
  for (const { labels: wanted, milestone, file } of issues) {
    const lost = wanted.filter((label) => !labels.includes(label));
    if (lost.length > 0) {
      throw new CliError(`${file}: the repo has no label ${lost.join(", ")}.`);
    }
    if (milestone && !milestones.some(({ title }) => title === milestone)) {
      throw new CliError(`${file}: the repo has no open milestone "${milestone}".`);
    }
  }
}

/** `vk gh:issue:seed`: turns a folder of files into issues. It can run again after a failure. */
export function issueSeed(
  { dir }: { dir: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const issues = readFolder(context, dir);
  const repo = openGithub(context);
  const host = createGithubHost(repo);
  const project = issues.some(({ fields }) => Object.keys(fields).length > 0)
    ? openFields(repo)
    : null;
  const known = host.hostedIssues();
  assertKnown(host, issues);
  const todo = issues.map((issue) => ({
    issue,
    fields: project ? resolveFields(issue, project) : [],
    match: known.find(({ title }) => title === issue.title),
  }));
  const fresh = todo.filter(({ match }) => !match).length;
  const plan = [
    `create ${String(fresh)} and reuse ${String(todo.length - fresh)} issues in ${host.name}`,
  ];
  const describe = (made: { title: string; number: number | null; reused: boolean }[]) => ({
    data: { issues: made },
    text: made.map(({ title, number, reused }) => {
      const at = number === null ? "" : `#${String(number)} `;
      return `${reused ? "Reused" : "Created"} ${at}${title}`;
    }),
  });
  if (options.dryRun) {
    const preview = todo.map(({ issue, match }) => ({
      title: issue.title,
      number: match?.number ?? null,
      reused: match !== undefined,
    }));
    return Promise.resolve({
      data: { issues: preview, plan, dryRun: true },
      text: preview.map(
        ({ title, number }) =>
          `Would ${number === null ? "create" : `reuse #${String(number)}`} ${title}`,
      ),
    });
  }
  return perform(plan, {}, context, options, confirm, () => {
    const made = todo.map(({ issue, fields, match }) => {
      const { title, body, labels, assignees, milestone } = issue;
      let target = match;
      if (!target) {
        const { number } = host.createIssue({ title, body, labels, assignees, milestone });
        target = host.hostedIssue(number);
      }
      // Also for a reused issue: an earlier run may have stopped before the board.
      if (project && Object.keys(issue.fields).length > 0) {
        place(repo, project, target.id, fields, match !== undefined);
      }
      return { title, number: target.number, url: target.url, reused: match !== undefined };
    });
    return describe(made);
  });
}
