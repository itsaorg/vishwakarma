#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Builds or repairs the GitHub Project board from `.github/project.json`.
 * Matching fields are kept. A view is renamed from its old name (`was`) and gets the
 * layout, filter and visible fields of the definition; settings the definition leaves
 * out stay as they are. Nothing is ever deleted.
 *
 * HOW TO RUN:
 *   npm run gh:project:init -- --dry-run
 *   npm run gh:project:init -- --yes
 *   npm run gh:project:init -- --yes --owner <user-or-org>
 *
 * @module gh-project-init
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  boxBanner,
  boxDone,
  forwardedArgs,
  hasYesFlag,
  logError,
  logInfo,
  logOk,
  logSkip,
  repoRoot,
  requireGithubOwnerRepo,
} from "../../../lib/tool-lib.mjs";
import { flagValue, graphql } from "../lib/client.mjs";

const PROJECT_QUERY = `query($login: String!, $title: String!) {
  repositoryOwner(login: $login) {
    __typename
    id
    ... on ProjectV2Owner {
      projectsV2(first: 50, query: $title) {
        nodes {
          id number title url template
          views(first: 50) { nodes {
            id name layout filter
            configuration { visibleFields(first: 50) { nodes {
              ... on ProjectV2FieldCommon { name }
            } } }
          } }
          fields(first: 50) { nodes {
            ... on ProjectV2FieldCommon { id name dataType }
            ... on ProjectV2SingleSelectField { options { id name } }
          } }
        }
      }
    }
  }
}`;

/**
 * Reads the board definition.
 *
 * @returns {any} Parsed `.github/project.json`.
 */
export function readBoard() {
  return JSON.parse(readFileSync(path.join(repoRoot, ".github", "project.json"), "utf8"));
}

/**
 * Finds the owner and, when it exists, the board with that exact title.
 *
 * @param {string} login - User or org.
 * @param {string} title - Board title.
 * @returns {{ owner: any, project: any }} Owner and project (or undefined).
 */
export function findProject(login, title) {
  const owner = graphql(PROJECT_QUERY, { login, title }).repositoryOwner;
  if (!owner) {
    throw new Error(`No GitHub user or organization named ${login}.`);
  }
  const nodes = owner.projectsV2?.nodes ?? [];
  return { owner, project: nodes.find((/** @type {any} */ node) => node.title === title) };
}

/**
 * Lists what the board still needs.
 *
 * @param {any} board - Definition from `.github/project.json`.
 * @param {any} project - Current project, or undefined.
 * @returns {{ create: any[], update: any[], views: any[], adjust: any[] }} Missing fields, fields whose options differ, missing views, and views to change.
 */
export function planBoard(board, project) {
  const fields = new Map((project?.fields.nodes ?? []).map((/** @type {any} */ f) => [f.name, f]));
  const views = new Map((project?.views.nodes ?? []).map((/** @type {any} */ v) => [v.name, v]));
  /** @type {any[]} */
  const create = [];
  /** @type {any[]} */
  const update = [];
  for (const field of board.fields) {
    const current = fields.get(field.name);
    if (!current) {
      create.push(field);
      continue;
    }
    const have = (current.options ?? []).map((/** @type {any} */ option) => option.name);
    const want = (field.options ?? []).map((/** @type {any} */ option) => option.name);
    if (want.some((/** @type {string} */ name) => !have.includes(name))) {
      update.push({ field, current });
    }
  }
  /** @type {any[]} */
  const missing = [];
  /** @type {any[]} */
  const adjust = [];
  for (const view of board.views) {
    const current = views.get(view.name) ?? views.get(view.was);
    if (!current) {
      missing.push(view);
      continue;
    }
    const changes = viewChanges(view, current);
    if (Object.keys(changes).length > 0) {
      adjust.push({ view, current, changes });
    }
  }
  return { create, update, views: missing, adjust };
}

/**
 * Compares a view with its definition. What the definition leaves out is not compared.
 *
 * @param {any} view - View from the definition.
 * @param {any} current - View on the board.
 * @returns {{ name?: string, layout?: string, filter?: string, fields?: string[] }} What to change.
 */
export function viewChanges(view, current) {
  /** @type {{ name?: string, layout?: string, filter?: string, fields?: string[] }} */
  const changes = {};
  if (view.name !== current.name) {
    changes.name = view.name;
  }
  if (view.layout !== current.layout) {
    changes.layout = view.layout;
  }
  if (view.filter !== undefined && view.filter !== (current.filter ?? "")) {
    changes.filter = view.filter;
  }
  const have = (current.configuration?.visibleFields.nodes ?? []).map(
    (/** @type {any} */ field) => field.name,
  );
  if (view.fields && view.fields.join("\n") !== have.join("\n")) {
    changes.fields = view.fields;
  }
  return changes;
}

/**
 * Turns view changes into API input.
 *
 * @param {{ name?: string, layout?: string, filter?: string, fields?: string[] }} changes - Changes.
 * @param {any[]} fields - Fields on the board.
 * @returns {Record<string, unknown>} Input without the view id.
 */
export function viewInput({ fields: names, ...rest }, fields) {
  if (!names) {
    return rest;
  }
  const visibleFieldIds = names.map((name) => {
    const field = fields.find((item) => item.name === name);
    if (!field) {
      throw new Error(`The board has no field "${name}".`);
    }
    return field.id;
  });
  return { ...rest, configuration: { visibleFieldIds } };
}

/**
 * Changes one view.
 *
 * @param {string} viewId - View node id.
 * @param {Record<string, unknown>} input - Result of `viewInput`.
 */
function updateView(viewId, input) {
  graphql(
    `
      mutation ($input: UpdateProjectV2ViewInput!) {
        updateProjectV2View(input: $input) {
          clientMutationId
        }
      }
    `,
    { input: { viewId, ...input } },
  );
}

/**
 * Turns catalog options into API options, keeping the ids of options that already exist.
 *
 * @param {any[]} options - Catalog options.
 * @param {any[]} [current] - Options on the board.
 * @returns {any[]} API options.
 */
export function mergeOptions(options, current = []) {
  const wanted = options.map((option) => {
    const match = current.find((item) => item.name === option.name);
    return { ...option, ...(match ? { id: match.id } : {}) };
  });
  return wanted;
}

/**
 * Creates one field.
 *
 * @param {string} projectId - Project node id.
 * @param {any} field - Catalog field.
 */
function createField(projectId, field) {
  /** @type {Record<string, unknown>} */
  const input = { projectId, name: field.name, dataType: field.type };
  if (field.type === "SINGLE_SELECT") {
    input.singleSelectOptions = field.options;
  }
  if (field.type === "ITERATION") {
    const startDate = new Date().toISOString().slice(0, 10);
    input.iterationConfiguration = { startDate, duration: field.durationDays, iterations: [] };
  }
  graphql(
    `
      mutation ($input: CreateProjectV2FieldInput!) {
        createProjectV2Field(input: $input) {
          clientMutationId
        }
      }
    `,
    { input },
  );
  logOk(`Field created: ${field.name}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("📋 project board");
  try {
    const args = forwardedArgs();
    const board = readBoard();
    const repo = requireGithubOwnerRepo();
    const login = flagValue(args, "--owner") ?? repo.split("/")[0];
    let { owner, project } = findProject(login, board.title);
    const plan = planBoard(board, project);
    logInfo(`${project ? `Repair ${project.url}` : `Create "${board.title}" for ${login}`}`);
    logInfo(`Fields to create: ${plan.create.map((f) => f.name).join(", ") || "none"}`);
    logInfo(`Fields to update: ${plan.update.map((u) => u.field.name).join(", ") || "none"}`);
    logInfo(`Views to create: ${plan.views.map((v) => v.name).join(", ") || "none"}`);
    const names = plan.adjust.map(({ current, changes }) =>
      changes.name ? `${current.name} → ${changes.name}` : current.name,
    );
    logInfo(`Views to change: ${names.join(", ") || "none"}`);
    if (args.includes("--dry-run") || !hasYesFlag()) {
      logSkip("Nothing was changed. Pass --yes without --dry-run to apply.");
      process.exit(0);
    }

    if (!project) {
      graphql(
        `
          mutation ($input: CreateProjectV2Input!) {
            createProjectV2(input: $input) {
              projectV2 {
                id
              }
            }
          }
        `,
        { input: { ownerId: owner.id, title: board.title } },
      );
      ({ project } = findProject(login, board.title));
      if (!project) {
        throw new Error("The board was created but could not be read back. Run this again.");
      }
      logOk(`Created ${project.url}`);
    }
    graphql(
      `
        mutation ($input: UpdateProjectV2Input!) {
          updateProjectV2(input: $input) {
            clientMutationId
          }
        }
      `,
      {
        input: { projectId: project.id, shortDescription: board.description, readme: board.readme },
      },
    );

    const todo = planBoard(board, project);
    for (const { field, current } of todo.update) {
      graphql(
        `
          mutation ($input: UpdateProjectV2FieldInput!) {
            updateProjectV2Field(input: $input) {
              clientMutationId
            }
          }
        `,
        {
          input: {
            fieldId: current.id,
            singleSelectOptions: mergeOptions(field.options, current.options),
          },
        },
      );
      logOk(`Options set: ${field.name}`);
    }
    for (const field of todo.create) {
      createField(project.id, field);
    }
    const fields = findProject(login, board.title).project.fields.nodes;
    for (const { view, current, changes } of todo.adjust) {
      updateView(current.id, viewInput(changes, fields));
      logOk(`View changed: ${view.name}`);
    }
    for (const view of todo.views) {
      const made = graphql(
        `
          mutation ($input: CreateProjectV2ViewInput!) {
            createProjectV2View(input: $input) {
              projectV2View {
                id
              }
            }
          }
        `,
        { input: { projectId: project.id, name: view.name, layout: view.layout } },
      );
      const { name, layout } = view;
      const input = viewInput(viewChanges(view, { name, layout }), fields);
      if (Object.keys(input).length > 0) {
        updateView(made.createProjectV2View.projectV2View.id, input);
      }
      logOk(`View created: ${view.name}`);
    }

    const repoId = graphql(
      `
        query ($owner: String!, $name: String!) {
          repository(owner: $owner, name: $name) {
            id
          }
        }
      `,
      { owner: repo.split("/")[0], name: repo.split("/")[1] },
    ).repository.id;
    if (login === repo.split("/")[0]) {
      graphql(
        `
          mutation ($input: LinkProjectV2ToRepositoryInput!) {
            linkProjectV2ToRepository(input: $input) {
              clientMutationId
            }
          }
        `,
        { input: { projectId: project.id, repositoryId: repoId } },
      );
      logOk(`Linked to ${repo}`);
    }
    if (owner.__typename === "Organization" && board.template && !project.template) {
      graphql(
        `
          mutation ($input: MarkProjectV2AsTemplateInput!) {
            markProjectV2AsTemplate(input: $input) {
              clientMutationId
            }
          }
        `,
        { input: { projectId: project.id } },
      );
      logOk("Marked as an organization template.");
    }
    logInfo(project.url);
    boxDone("project board");
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
