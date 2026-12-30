// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { gh, graphql, openGithub, restList } from "../github/client.js";
import { findProject, readBoardSpec } from "../github/project.js";
import type { CliContext, CommandResult, GithubRepo, GlobalOptions } from "../types/index.js";

const metaSchema = z.strictObject({
  title: z.string().trim().min(1),
  labels: z.array(z.string()).default([]),
  assignees: z.array(z.string()).default([]),
  milestone: z.string().optional(),
  fields: z.record(z.string(), z.string()).default({}),
});
const knownSchema = z.object({
  number: z.int(),
  title: z.string(),
  url: z.string(),
  id: z.string(),
});
const KNOWN = ["--json", "number,title,url,id"];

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

/** Finds the board, when an issue sets a field on it. */
function openFields(repo: GithubRepo) {
  const owner = repo.config?.github.owner ?? repo.owner;
  const { title } = readBoardSpec(repo.root);
  const { project } = findProject(repo, owner, title);
  if (!project) {
    throw new CliError(`${owner} has no board "${title}". Create it with: vk gh:project:init`);
  }
  return project;
}

/** Looks up the ids of the fields an issue sets. */
function resolveFields({ fields, file }: IssueFile, project: ReturnType<typeof openFields>) {
  return Object.entries(fields).map(([name, value]) => {
    const field = project.fields.nodes.find((entry) => entry.name === name);
    const option = field?.options?.find((entry) => entry.name === value);
    if (!field || !option) {
      const known = field?.options?.map((entry) => entry.name).join(", ");
      throw new CliError(
        `${file}: the board has no ${name} "${value}".${known ? ` Use ${known}.` : ""}`,
      );
    }
    return { fieldId: field.id, value: { singleSelectOptionId: option.id } };
  });
}

/** Refuses labels and milestones the repo does not have, before the first issue exists. */
function assertKnown(repo: GithubRepo, issues: IssueFile[]): void {
  const base = `repos/${repo.owner}/${repo.repo}`;
  const labels = restList(repo, `${base}/labels?per_page=100`, z.object({ name: z.string() }));
  const milestones = issues.some(({ milestone }) => milestone)
    ? restList(repo, `${base}/milestones?per_page=100`, z.object({ title: z.string() }))
    : [];
  for (const { labels: wanted, milestone, file } of issues) {
    const lost = wanted.filter((label) => !labels.some(({ name }) => name === label));
    if (lost.length > 0) {
      throw new CliError(`${file}: the repo has no label ${lost.join(", ")}.`);
    }
    if (milestone && !milestones.some(({ title }) => title === milestone)) {
      throw new CliError(`${file}: the repo has no open milestone "${milestone}".`);
    }
  }
}

const ADD = `mutation($input: AddProjectV2ItemByIdInput!) { addProjectV2ItemById(input: $input) {
  item { id fieldValues(first: 50) { nodes {
    ... on ProjectV2ItemFieldSingleSelectValue { field { ... on ProjectV2FieldCommon { id } } }
  } } }
} }`;
const addedSchema = z.object({
  addProjectV2ItemById: z.object({
    item: z.object({
      id: z.string(),
      fieldValues: z.object({
        nodes: z.array(z.object({ field: z.object({ id: z.string() }).optional() })),
      }),
    }),
  }),
});

/** Puts an issue on the board and sets its fields. A reused one keeps the values it has. */
function place(
  repo: GithubRepo,
  project: ReturnType<typeof openFields>,
  id: string,
  fields: ReturnType<typeof resolveFields>,
  reused: boolean,
): void {
  const { item } = graphql(
    repo,
    ADD,
    { input: { projectId: project.id, contentId: id } },
    addedSchema,
  ).addProjectV2ItemById;
  const taken = reused ? item.fieldValues.nodes.map(({ field }) => field?.id) : [];
  for (const field of fields.filter(({ fieldId }) => !taken.includes(fieldId))) {
    graphql(
      repo,
      "mutation($input: UpdateProjectV2ItemFieldValueInput!) { updateProjectV2ItemFieldValue(input: $input) { clientMutationId } }",
      { input: { projectId: project.id, itemId: item.id, ...field } },
      z.unknown(),
    );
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
  const project = issues.some(({ fields }) => Object.keys(fields).length > 0)
    ? openFields(repo)
    : null;
  const known = z
    .array(knownSchema)
    .parse(JSON.parse(gh(repo, ["issue", "list", "--state", "all", "--limit", "5000", ...KNOWN])));
  assertKnown(repo, issues);
  const todo = issues.map((issue) => ({
    issue,
    fields: project ? resolveFields(issue, project) : [],
    match: known.find(({ title }) => title === issue.title),
  }));
  const fresh = todo.filter(({ match }) => !match).length;
  const plan = [
    `create ${String(fresh)} and reuse ${String(todo.length - fresh)} issues in ${repo.owner}/${repo.repo}`,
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
      const { title, body, labels, assignees, milestone, file } = issue;
      let target = match;
      if (!target) {
        const args = ["issue", "create", "--title", title, "--body-file", "-"];
        const extra = [
          ...labels.flatMap((name) => ["--label", name]),
          ...assignees.flatMap((login) => ["--assignee", login]),
          ...(milestone ? ["--milestone", milestone] : []),
        ];
        const answer = gh(repo, [...args, ...extra], body);
        const number = /\/issues\/(\d+)\s*$/.exec(answer)?.[1];
        if (!number) {
          throw new CliError(`${file}: gh did not say which issue it made: ${answer}`);
        }
        target = knownSchema.parse(JSON.parse(gh(repo, ["issue", "view", number, ...KNOWN])));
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
