#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Puts every repo of the owner on the board, except the ones listed under
 * `repositories.exclude` in `.github/project.json` and archived repos.
 *
 * It links the repos, adds all their issues and open pull requests, and sets the
 * status. Closed cards become Done. An open card gets a status when it has none,
 * leaves Backlog or Ready when its branch or pull request exists, and becomes
 * Blocked with the `🚦 status:blocked` label. Archived cards are left alone and
 * nothing is ever removed, so a second run changes nothing.
 *
 * `.github/workflows/project-sync.yml` runs it on every push to
 * `develop` or `main`, and every hour.
 *
 * HOW TO RUN:
 *   npm run gh:project:sync -- --dry-run
 *   npm run gh:project:sync -- --yes
 *
 * @module gh-project-sync
 */

import path from "node:path";
import { setTimeout } from "node:timers/promises";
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
  requireGithubOwnerRepo,
} from "../../lib/tool-lib.mjs";
import { statusOption } from "../issue/move.mjs";
import { graphql } from "../lib/client.mjs";
import { findProject, readBoard } from "./init.mjs";

const PAGE = "pageInfo { hasNextPage endCursor }";
const PULL = "id state url";
const ISSUE = `id state url
  labels(first: 50) { nodes { name } }
  closedByPullRequestsReferences(first: 10) { nodes { state } }
  linkedBranches(first: 1) { totalCount }`;
const BATCH = 25;
const LABEL = "🚦 status:";
/** GitHub's "Item added to project" workflow sets its own status a moment after a card is added. */
const SETTLE_MS = 10_000;

/**
 * Reads every page of a list.
 *
 * @param {(after: string | null) => any} read - Returns one connection.
 * @returns {any[]} All nodes.
 */
export function allPages(read) {
  /** @type {any[]} */
  const nodes = [];
  /** @type {string | null} */
  let after = null;
  do {
    const page = read(after);
    nodes.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

/**
 * Splits the repos of the owner into the ones for the board and the archived ones.
 *
 * @param {any[]} repos - Repos of the owner.
 * @param {string[]} [exclude] - Repo names that stay off the board.
 * @returns {{ wanted: any[], archived: any[] }} Repos to link, and repos GitHub keeps read-only.
 */
export function pickRepos(repos, exclude = []) {
  const kept = repos.filter((repo) => !exclude.includes(repo.name));
  return {
    wanted: kept.filter((repo) => !repo.isArchived),
    archived: kept.filter((repo) => repo.isArchived),
  };
}

/**
 * Chooses the status slug a card should get.
 *
 * @param {any} content - Issue or pull request.
 * @param {string | undefined} current - Status name on the board.
 * @returns {string | null} Slug, or null to leave the card alone.
 */
export function nextStatus(content, current) {
  if (content.state !== "OPEN") {
    return current?.endsWith("Done") ? null : "done";
  }
  if (!content.labels) {
    return current ? null : "in-review";
  }
  const label = content.labels.nodes
    .map((/** @type {any} */ item) => item.name)
    .find((/** @type {string} */ name) => name.startsWith(LABEL))
    ?.slice(LABEL.length);
  if (label === "blocked") {
    return current?.endsWith("Blocked") ? null : "blocked";
  }
  if (current && !/(Backlog|Ready)$/.test(current)) {
    return null;
  }
  const pulls = content.closedByPullRequestsReferences?.nodes ?? [];
  if (pulls.some((/** @type {any} */ pull) => pull.state === "OPEN")) {
    return "in-review";
  }
  if (content.linkedBranches?.totalCount > 0) {
    return "in-progress";
  }
  return current ? null : (label ?? "backlog");
}

/**
 * Sends one mutation for many inputs, a few at a time in one request.
 *
 * @param {string} name - Mutation name.
 * @param {Record<string, unknown>[]} inputs - One input object for each call.
 * @param {string} [returns] - Selection.
 * @returns {any[]} Payloads, in the order of the inputs.
 */
function mutateAll(name, inputs, returns = "clientMutationId") {
  const type = `${name[0].toUpperCase()}${name.slice(1)}Input!`;
  /** @type {any[]} */
  const payloads = [];
  for (let at = 0; at < inputs.length; at += BATCH) {
    const batch = inputs.slice(at, at + BATCH);
    const head = batch.map((_, index) => `$i${index}: ${type}`).join(", ");
    const calls = batch.map((_, index) => `m${index}: ${name}(input: $i${index}) { ${returns} }`);
    const variables = Object.fromEntries(batch.map((input, index) => [`i${index}`, input]));
    const data = graphql(`mutation (${head}) { ${calls.join(" ")} }`, variables);
    payloads.push(...batch.map((_, index) => data[`m${index}`]));
  }
  return payloads;
}

/**
 * Reads the repos, their issues and open pull requests, and the cards.
 *
 * @param {string} login - Owner of the board.
 * @param {any} project - The board.
 * @param {string[]} [exclude] - Repo names that stay off the board.
 * @returns {{ link: any[], archived: any[], cards: any[] }} What is missing.
 */
function readPlan(login, project, exclude) {
  const repos = allPages(
    (after) =>
      graphql(
        `query ($login: String!, $after: String) { repositoryOwner(login: $login) {
          repositories(first: 100, after: $after, ownerAffiliations: OWNER) {
            ${PAGE} nodes { id name isArchived }
          } } }`,
        { login, after },
      ).repositoryOwner.repositories,
  );
  const linked = allPages(
    (after) =>
      graphql(
        `query ($id: ID!, $after: String) { node(id: $id) { ... on ProjectV2 {
          repositories(first: 100, after: $after) { ${PAGE} nodes { id } } } } }`,
        { id: project.id, after },
      ).node.repositories,
  ).map((repo) => repo.id);
  const items = allPages(
    (after) =>
      graphql(
        `query ($id: ID!, $after: String) { node(id: $id) { ... on ProjectV2 {
          items(first: 100, after: $after, archivedStates: [ARCHIVED, NOT_ARCHIVED]) { ${PAGE} nodes {
            id isArchived content { ... on Issue { ${ISSUE} } ... on PullRequest { ${PULL} } }
            fieldValueByName(name: "Status") {
              ... on ProjectV2ItemFieldSingleSelectValue { name }
            }
          } } } } }`,
        { id: project.id, after },
      ).node.items,
  ).filter((item) => item.content?.id);

  const { wanted, archived } = pickRepos(repos, exclude);
  const onBoard = new Set(items.map((item) => item.content.id));
  const fresh = wanted.flatMap((repo) =>
    [
      { list: "issues(first: 100, after: $after", select: ISSUE },
      { list: "pullRequests(first: 100, after: $after, states: OPEN", select: PULL },
    ]
      .flatMap(({ list, select }) =>
        allPages(
          (after) =>
            graphql(
              `query ($id: ID!, $after: String) { node(id: $id) { ... on Repository {
                list: ${list}, orderBy: { field: CREATED_AT, direction: ASC }) {
                  ${PAGE} nodes { ${select} } } } } }`,
              { id: repo.id, after },
            ).node.list,
        ),
      )
      .filter((content) => !onBoard.has(content.id))
      .map((content) => ({ content, status: nextStatus(content, undefined) })),
  );
  const stale = items
    .filter((item) => !item.isArchived)
    .map((item) => ({
      itemId: item.id,
      content: item.content,
      status: nextStatus(item.content, item.fieldValueByName?.name),
    }))
    .filter((card) => card.status);
  return {
    link: wanted.filter((repo) => !linked.includes(repo.id)),
    archived,
    cards: [...fresh, ...stale],
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("🔄 project sync");
  try {
    const args = forwardedArgs();
    const board = readBoard();
    const login = requireGithubOwnerRepo().split("/")[0];
    const { project } = findProject(login, board.title);
    if (!project) {
      throw new Error("There is no board yet. Run: npm run gh:project:init -- --yes");
    }
    const field = project.fields.nodes.find((/** @type {any} */ item) => item.name === "Status");
    const plan = readPlan(login, project, board.repositories?.exclude);
    logInfo(`Repos to link: ${plan.link.map((repo) => repo.name).join(", ") || "none"}`);
    if (plan.archived.length > 0) {
      logSkip(`Archived: ${plan.archived.map((repo) => repo.name).join(", ")}`);
    }
    for (const card of plan.cards) {
      logInfo(`${card.itemId ? "Set" : "Add"} ${card.content.url} → ${card.status}`);
    }
    logInfo(`${plan.cards.length} cards to add or change`);
    if (args.includes("--dry-run") || !hasYesFlag()) {
      logSkip("Nothing was changed. Pass --yes without --dry-run to apply.");
      process.exit(0);
    }

    const projectId = project.id;
    const options = plan.cards.map(({ status }) => {
      const option = statusOption(status, field.options);
      if (!option) {
        throw new Error(`The board has no status for "${status}".`);
      }
      return option.id;
    });
    for (const repo of plan.link) {
      try {
        mutateAll("linkProjectV2ToRepository", [{ projectId, repositoryId: repo.id }]);
        logOk(`Linked ${repo.name}`);
      } catch (error) {
        // A token that may not link repos can still keep the cards up to date.
        logSkip(`${repo.name} is not linked: ${error instanceof Error ? error.message : error}`);
      }
    }
    const fresh = plan.cards.filter((card) => !card.itemId);
    const added = mutateAll(
      "addProjectV2ItemById",
      fresh.map((card) => ({ projectId, contentId: card.content.id })),
      "item { id }",
    );
    fresh.forEach((card, index) => {
      card.itemId = added[index].item.id;
    });
    if (fresh.length > 0) {
      await setTimeout(SETTLE_MS);
    }
    mutateAll(
      "updateProjectV2ItemFieldValue",
      plan.cards.map((card, index) => ({
        projectId,
        itemId: card.itemId,
        fieldId: field.id,
        value: { singleSelectOptionId: options[index] },
      })),
    );
    logOk(`${plan.cards.length} cards added or changed`);
    logInfo(project.url);
    boxDone("project sync");
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
