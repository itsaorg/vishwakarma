// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { GithubRepo } from "../types/index.js";
import { graphql } from "./client.js";
import { findProject, readBoardSpec } from "./project.js";

/** Finds the board, when an issue sets a field on it. */
export function openFields(repo: GithubRepo) {
  const owner = repo.config?.github.owner ?? repo.owner;
  const { title } = readBoardSpec(repo.root);
  const { project } = findProject(repo, owner, title);
  if (!project) {
    throw new CliError(`${owner} has no board "${title}". Create it with: vk gh:project:init`);
  }
  return project;
}

/** Looks up the ids of the fields an issue sets. */
export function resolveFields(
  { fields, file }: { fields: Record<string, string>; file: string },
  project: ReturnType<typeof openFields>,
) {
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
export function place(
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
