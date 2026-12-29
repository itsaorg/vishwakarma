#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Creates issues from a folder of Markdown files and puts each on the board.
 * Each file opens with a JSON front matter block: title, labels, milestone, assignees, fields.
 * An issue whose title already exists is reused, so the script is safe to run again.
 *
 * HOW TO RUN:
 *   npm run gh:issue:seed -- --dir .git/issues --dry-run
 *   npm run gh:issue:seed -- --dir .git/issues --yes
 *
 * @module gh-issue-seed
 */

import { readdirSync, readFileSync } from "node:fs";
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
import { flagValue, gh, graphql } from "../lib/client.mjs";
import { findProject, readBoard } from "../project/init.mjs";

/**
 * Splits an issue file into its metadata and body.
 *
 * @param {string} text - File content.
 * @returns {{ title: string, labels: string[], milestone?: string, assignees: string[], fields: Record<string, string>, body: string }} Issue.
 */
export function parseIssueFile(text) {
  const match = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    throw new Error("An issue file needs a JSON front matter block between --- lines.");
  }
  const meta = JSON.parse(match[1]);
  const body = match[2].trim();
  if (!meta.title || !body) {
    throw new Error("An issue file needs a title and a body.");
  }
  return { labels: [], assignees: [], fields: {}, ...meta, body };
}

/**
 * Resolves board field values to option ids, and fails on an unknown field or option.
 *
 * @param {Record<string, string>} values - Field name to option name.
 * @param {any[]} fields - Board fields.
 * @returns {{ fieldId: string, optionId: string }[]} Updates.
 */
export function resolveFieldValues(values, fields) {
  return Object.entries(values).map(([name, value]) => {
    const field = fields.find((item) => item.name === name);
    const option = field?.options?.find((/** @type {any} */ item) => item.name === value);
    if (!option) {
      throw new Error(`The board has no option "${value}" in the field "${name}".`);
    }
    return { fieldId: field.id, optionId: option.id };
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("🌱 seed issues");
  try {
    const args = forwardedArgs();
    const dir = flagValue(args, "--dir");
    if (!dir) {
      throw new Error("Pass --dir <folder of issue files>.");
    }
    const folder = path.resolve(repoRoot, dir);
    const issues = readdirSync(folder)
      .filter((name) => name.endsWith(".md"))
      .sort()
      .map((name) => parseIssueFile(readFileSync(path.join(folder, name), "utf8")));
    const repo = requireGithubOwnerRepo();
    const board = readBoard();
    const { project } = findProject(repo.split("/")[0], board.title);
    if (!project) {
      throw new Error("The board does not exist. Run npm run gh:project:init first.");
    }
    const updates = issues.map((issue) => resolveFieldValues(issue.fields, project.fields.nodes));
    const known = JSON.parse(
      gh(["issue", "list", "--state", "all", "--limit", "500", "--json", "title,url,id"]),
    );
    const dryRun = args.includes("--dry-run") || !hasYesFlag();

    for (const [index, issue] of issues.entries()) {
      let match = known.find((/** @type {any} */ item) => item.title === issue.title);
      logInfo(`${match ? "Reuse" : "Create"}: ${issue.title}`);
      if (dryRun) {
        continue;
      }
      if (!match) {
        const create = ["issue", "create", "--title", issue.title, "--body-file", "-"];
        issue.labels.forEach((label) => create.push("--label", label));
        issue.assignees.forEach((login) => create.push("--assignee", login));
        if (issue.milestone) {
          create.push("--milestone", issue.milestone);
        }
        const url = gh(create, issue.body).split("\n").at(-1) ?? "";
        match = JSON.parse(gh(["issue", "view", url, "--json", "url,id"]));
        logOk(url);
      }
      const itemId = graphql(
        `
          mutation ($input: AddProjectV2ItemByIdInput!) {
            addProjectV2ItemById(input: $input) {
              item {
                id
              }
            }
          }
        `,
        { input: { projectId: project.id, contentId: match.id } },
      ).addProjectV2ItemById.item.id;
      for (const { fieldId, optionId } of updates[index]) {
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
              itemId,
              fieldId,
              value: { singleSelectOptionId: optionId },
            },
          },
        );
      }
    }
    if (dryRun) {
      logSkip("Nothing was changed. Pass --yes without --dry-run to apply.");
    }
    boxDone("seed issues");
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
