// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { BoardField, BoardSpec, GithubRepo } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { graphql } from "./client.js";
import { DEFAULT_BOARD } from "./default-board.js";

const specSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(""),
  readme: z.string().default(""),
  template: z.boolean().default(false),
  fields: z.array(
    z.object({
      name: z.string(),
      type: z.enum(["SINGLE_SELECT", "ITERATION", "TEXT", "NUMBER", "DATE"]),
      options: z
        .array(z.object({ name: z.string(), color: z.string(), description: z.string() }))
        .optional(),
      durationDays: z.int().optional(),
    }),
  ),
  views: z.array(z.object({ name: z.string(), layout: z.string(), filter: z.string().optional() })),
});

const optionSchema = z.object({ id: z.string(), name: z.string() });
const projectSchema = z.object({
  id: z.string(),
  number: z.int(),
  title: z.string(),
  url: z.string(),
  template: z.boolean(),
  views: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
  fields: z.object({
    nodes: z.array(
      z.object({ id: z.string(), name: z.string(), options: z.array(optionSchema).optional() }),
    ),
  }),
});
type Project = z.infer<typeof projectSchema>;

const QUERY = `query($login: String!, $title: String!) {
  repositoryOwner(login: $login) {
    __typename id
    ... on ProjectV2Owner { projectsV2(first: 50, query: $title) { nodes {
      id number title url template
      views(first: 50) { nodes { name } }
      fields(first: 50) { nodes {
        ... on ProjectV2FieldCommon { id name }
        ... on ProjectV2SingleSelectField { options { id name } }
      } }
    } } }
  }
}`;

/** Reads the board definition of the repo, or the built-in one. */
export function readBoardSpec(root: string): BoardSpec {
  const file = path.join(root, ".github", "project.json");
  if (!existsSync(file)) {
    return DEFAULT_BOARD;
  }
  const parsed = specSchema.safeParse(readJson(file));
  if (!parsed.success) {
    throw new CliError(`${file} is not a valid board definition.`);
  }
  return parsed.data;
}

/** Finds the owner, and the board with exactly this title. */
export function findProject(repo: GithubRepo, login: string, title: string) {
  const shape = z.object({
    repositoryOwner: z
      .object({
        __typename: z.string(),
        id: z.string(),
        projectsV2: z.object({ nodes: z.array(projectSchema) }),
      })
      .nullable(),
  });
  const owner = graphql(repo, QUERY, { login, title }, shape).repositoryOwner;
  if (!owner) {
    throw new CliError(`There is no GitHub user or organization called ${login}.`);
  }
  return { owner, project: owner.projectsV2.nodes.find((node) => node.title === title) ?? null };
}

/** Lists what the board still needs. */
export function planBoard(spec: BoardSpec, project: Project | null) {
  const fields = new Map(project?.fields.nodes.map((field) => [field.name, field]));
  const views = new Set(project?.views.nodes.map((view) => view.name));
  return {
    create: spec.fields.filter((field) => !fields.has(field.name)),
    update: spec.fields.filter((field) => {
      const have = new Set(fields.get(field.name)?.options?.map(({ name }) => name));
      return fields.has(field.name) && field.options?.some(({ name }) => !have.has(name));
    }),
    views: spec.views.filter((view) => !views.has(view.name)),
  };
}

/** Sends one mutation that takes a single input object. */
function mutate<T>(
  repo: GithubRepo,
  name: string,
  input: object,
  returns = "clientMutationId",
  shape: z.ZodType<T> = z.unknown() as z.ZodType<T>,
): T {
  const type = `${name.charAt(0).toUpperCase()}${name.slice(1)}Input!`;
  const query = `mutation($input: ${type}) { ${name}(input: $input) { ${returns} } }`;
  return graphql(repo, query, { input }, z.object({ [name]: shape }))[name] as T;
}

/** The API input of a new field. */
function fieldInput(field: BoardField): object {
  return {
    name: field.name,
    dataType: field.type,
    ...(field.type === "SINGLE_SELECT" ? { singleSelectOptions: field.options ?? [] } : {}),
    ...(field.type === "ITERATION"
      ? {
          iterationConfiguration: {
            startDate: new Date().toISOString().slice(0, 10),
            duration: field.durationDays ?? 14,
            iterations: [],
          },
        }
      : {}),
  };
}

/** Creates the board or adds what is missing. Nothing is ever removed. */
export function applyBoard(repo: GithubRepo, login: string, spec: BoardSpec): string {
  let { owner, project } = findProject(repo, login, spec.title);
  if (!project) {
    mutate(repo, "createProjectV2", { ownerId: owner.id, title: spec.title });
    ({ owner, project } = findProject(repo, login, spec.title));
  }
  if (!project) {
    throw new CliError("The board was created but could not be read back. Run this again.");
  }
  const { id, fields } = project;
  mutate(repo, "updateProjectV2", {
    projectId: id,
    shortDescription: spec.description,
    readme: spec.readme,
  });
  const todo = planBoard(spec, project);
  for (const field of todo.update) {
    const current = fields.nodes.find(({ name }) => name === field.name);
    const known = current?.options ?? [];
    const wanted = field.options ?? [];
    // Options keep their id, so the cards that use them keep their value.
    const kept = wanted.map((option) => {
      const match = known.find(({ name }) => name === option.name);
      return match ? { ...option, id: match.id } : option;
    });
    const extra = known.filter(({ name }) => !wanted.some((option) => option.name === name));
    mutate(repo, "updateProjectV2Field", {
      fieldId: current?.id,
      singleSelectOptions: [
        ...kept,
        ...extra.map((option) => ({ ...option, color: "GRAY", description: "" })),
      ],
    });
  }
  for (const field of todo.create) {
    mutate(repo, "createProjectV2Field", { projectId: id, ...fieldInput(field) });
  }
  for (const { name, layout, filter } of todo.views) {
    const made = mutate(
      repo,
      "createProjectV2View",
      { projectId: id, name, layout },
      "projectV2View { id }",
      z.object({ projectV2View: z.object({ id: z.string() }) }),
    );
    if (filter) {
      mutate(repo, "updateProjectV2View", { viewId: made.projectV2View.id, filter });
    }
  }
  if (login === repo.owner) {
    const { repository } = graphql(
      repo,
      "query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }",
      { owner: repo.owner, name: repo.repo },
      z.object({ repository: z.object({ id: z.string() }) }),
    );
    mutate(repo, "linkProjectV2ToRepository", { projectId: id, repositoryId: repository.id });
  }
  if (spec.template && owner.__typename === "Organization" && !project.template) {
    mutate(repo, "markProjectV2AsTemplate", { projectId: id });
  }
  return project.url;
}
