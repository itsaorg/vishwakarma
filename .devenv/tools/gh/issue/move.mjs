#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Moves an issue to a status: sets the board field and swaps the `🚦 status:*` label.
 *
 * HOW TO RUN:
 *   npm run gh:issue:move -- 1 --status in-review --dry-run
 *   npm run gh:issue:move -- 1 --status in-review
 *
 * @module gh-issue-move
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  boxBanner,
  boxDone,
  forwardedArgs,
  logError,
  logInfo,
  logOk,
  logSkip,
  requireGithubOwnerRepo,
} from "../../../lib/tool-lib.mjs";
import { flagValue, gh, graphql } from "../lib/client.mjs";
import { findProject, readBoard } from "../project/init.mjs";

/**
 * Finds the board status for a label slug, so `in-review` gives `👀 In Review`.
 *
 * @param {string} slug - Status slug.
 * @param {{ name: string }[]} options - Status options.
 * @returns {any} The option, or undefined.
 */
export function statusOption(slug, options) {
  const words = (/** @type {string} */ name) =>
    name
      .replace(/^[^\p{L}]+/u, "")
      .toLowerCase()
      .replace(/\s+/g, "-");
  return options.find((option) => words(option.name) === slug);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("🚦 move issue");
  try {
    const args = forwardedArgs();
    const number = args[0] ?? "";
    const slug = flagValue(args, "--status") ?? "";
    if (!/^\d+$/.test(number) || !slug) {
      throw new Error("Usage: npm run gh:issue:move -- <issue> --status <slug> [--dry-run]");
    }
    const { project } = findProject(requireGithubOwnerRepo().split("/")[0], readBoard().title);
    const field = project?.fields.nodes.find((/** @type {any} */ item) => item.name === "Status");
    const option = statusOption(slug, field?.options ?? []);
    if (!option) {
      throw new Error(`The board has no status for "${slug}".`);
    }
    const issue = JSON.parse(gh(["issue", "view", number, "--json", "id,labels,title"]));
    const label = `🚦 status:${slug}`;
    const old = issue.labels
      .map((/** @type {any} */ item) => item.name)
      .filter((/** @type {string} */ name) => name.startsWith("🚦 status:") && name !== label);
    logInfo(`#${number} ${issue.title} → ${option.name}`);
    if (args.includes("--dry-run")) {
      logSkip("Nothing was changed.");
      process.exit(0);
    }
    const item = graphql(
      `
        mutation ($input: AddProjectV2ItemByIdInput!) {
          addProjectV2ItemById(input: $input) {
            item {
              id
            }
          }
        }
      `,
      { input: { projectId: project.id, contentId: issue.id } },
    ).addProjectV2ItemById.item;
    graphql(
      `
        mutation ($input: UpdateProjectV2ItemFieldValueInput!) {
          updateProjectV2ItemFieldValue(input: $input) {
            clientMutationId
          }
        }
      `,
      {
        input: {
          projectId: project.id,
          itemId: item.id,
          fieldId: field.id,
          value: { singleSelectOptionId: option.id },
        },
      },
    );
    const edit = ["issue", "edit", number, "--add-label", label];
    old.forEach((/** @type {string} */ name) => edit.push("--remove-label", name));
    gh(edit);
    logOk(`#${number} is ${option.name}`);
    boxDone("move issue");
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
