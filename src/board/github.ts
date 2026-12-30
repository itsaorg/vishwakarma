// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { gh, graphql, rest, restList } from "../github/client.js";
import { findProject, readBoardSpec } from "../github/project.js";
import type { Board, CardStatus, GithubRepo } from "../types/index.js";
import { assertClaimable, assertMove, isHeld, parseStatus, STATUSES } from "./status.js";

const fieldSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  options: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
});
const cardSchema = z.object({
  repository: z.object({
    issue: z
      .object({
        id: z.string().optional(),
        labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
        projectItems: z.object({
          nodes: z.array(
            z.object({
              id: z.string(),
              project: z.object({
                id: z.string(),
                number: z.int(),
                fields: z.object({ nodes: z.array(fieldSchema) }),
              }),
              fieldValueByName: z.object({ name: z.string().optional() }).nullable(),
            }),
          ),
        }),
      })
      .nullable(),
  }),
});

const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $number) {
    id
    labels(first: 100) { nodes { name } }
    projectItems(first: 20, includeArchived: false) { nodes {
      id
      project { id number fields(first: 50) { nodes {
        ... on ProjectV2SingleSelectField { id name options { id name } }
      } } }
      fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
    } }
  } }
}`;

const commentSchema = z.object({
  id: z.int(),
  body: z.string(),
  author_association: z.string(),
});
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const CLAIM = /<!-- vk-claim agent=(\S+) id=(\S+) -->/;
const RELEASE = "<!-- vk-release -->";

/** The board of a repo on GitHub. A claim is a comment, and the earliest one wins. */
export function githubBoard(repo: GithubRepo): Board {
  const base = `repos/${repo.owner}/${repo.repo}/issues`;

  /** Puts an issue on the board, in the first column. */
  const addItem = (contentId: string) => {
    const owner = repo.config?.github.owner ?? repo.owner;
    const wanted = repo.config?.github.project;
    const { title } = readBoardSpec(repo.root);
    const { project } = findProject(repo, owner, title);
    if (!project || (wanted !== undefined && project.number !== wanted)) {
      throw new CliError(`${owner} has no board "${title}". Create it with: vk gh:project:init`);
    }
    const added = graphql(
      repo,
      "mutation($input: AddProjectV2ItemByIdInput!) { addProjectV2ItemById(input: $input) { item { id } } }",
      { input: { projectId: project.id, contentId } },
      z.object({ addProjectV2ItemById: z.object({ item: z.object({ id: z.string() }) }) }),
    );
    return { id: added.addProjectV2ItemById.item.id, project, fieldValueByName: null };
  };

  /** Reads a card. With `add`, an issue that is not on the board yet gets there. */
  const read = (card: number, add = false) => {
    const variables = { owner: repo.owner, name: repo.repo, number: card };
    const { issue } = graphql(repo, QUERY, variables, cardSchema).repository;
    const wanted = repo.config?.github.project;
    const found = issue?.projectItems.nodes.find(
      ({ project }) => wanted === undefined || project.number === wanted,
    );
    const item = found ?? (add && issue?.id ? addItem(issue.id) : null);
    if (!issue || !item) {
      const id = String(card);
      throw new CliError(
        issue
          ? `Issue ${id} is not on the board. Put it there with: vk gh:issue:move ${id} --status ready`
          : `There is no issue ${id}.`,
      );
    }
    const status = parseStatus(item.fieldValueByName?.name ?? STATUSES.backlog.label);
    return { item, status, labels: issue.labels.nodes.map(({ name }) => name) };
  };

  /** The claim that counts: the earliest one after the last release, from a trusted account. */
  const activeClaim = (card: number) => {
    const url = `${base}/${String(card)}/comments?per_page=100`;
    const comments = restList(repo, url, commentSchema)
      .filter(({ author_association: role }) => TRUSTED.includes(role))
      .sort((a, b) => a.id - b.id);
    let claim: { agent: string; id: string } | null = null;
    for (const { body } of comments) {
      const [, agent, id] = CLAIM.exec(body) ?? [];
      if (body.includes(RELEASE)) {
        claim = null;
      } else if (!claim && agent && id) {
        claim = { agent, id };
      }
    }
    return claim;
  };

  /** Sets a single-select field, when the board has that option. */
  const setField = (
    item: ReturnType<typeof read>["item"],
    name: string,
    value: string,
  ): boolean => {
    const field = item.project.fields.nodes.find((entry) => entry.name === name);
    const option = field?.options?.find((entry) => entry.name === value);
    if (!field || !option) {
      return false;
    }
    graphql(
      repo,
      "mutation($input: UpdateProjectV2ItemFieldValueInput!) { updateProjectV2ItemFieldValue(input: $input) { clientMutationId } }",
      {
        input: {
          projectId: item.project.id,
          itemId: item.id,
          fieldId: field.id,
          value: { singleSelectOptionId: option.id },
        },
      },
      z.unknown(),
    );
    return true;
  };

  /** Keeps one label of a group on the issue, where the repo uses such labels. */
  const swapLabel = (card: number, labels: string[], group: string, value: string): void => {
    const pattern = new RegExp(`(?:^|\\s)${group}:`);
    const old = labels.filter((label) => pattern.test(label));
    const all = restList(
      repo,
      `repos/${repo.owner}/${repo.repo}/labels?per_page=100`,
      z.object({ name: z.string() }),
    );
    const wanted = all.find(({ name }) => pattern.test(name) && name.endsWith(`${group}:${value}`));
    if (!wanted || old.includes(wanted.name)) {
      return;
    }
    const removed = old.flatMap((label) => ["--remove-label", label]);
    gh(repo, ["issue", "edit", String(card), "--add-label", wanted.name, ...removed]);
  };

  const setStatus = (card: number, current: ReturnType<typeof read>, status: CardStatus): void => {
    if (!setField(current.item, "Status", STATUSES[status].label)) {
      throw new CliError(`The board has no status "${STATUSES[status].label}".`);
    }
    swapLabel(card, current.labels, "status", status);
  };

  const comment = (card: number, body: string): number => {
    const made = rest(repo, "POST", `${base}/${String(card)}/comments`, { body });
    return z.object({ id: z.int() }).parse(JSON.parse(made)).id;
  };

  return {
    status: (card) => read(card).status,
    claim: (card, { agent, role }) => {
      const current = read(card);
      assertClaimable(current.status);
      const taken = (by: string): CliError =>
        new CliError(`Issue ${String(card)} is already claimed by ${by}.`, ExitCode.blocked);
      const before = activeClaim(card);
      if (before) {
        throw taken(before.agent);
      }
      const id = randomUUID();
      const mine = comment(
        card,
        `Claimed by \`${agent}\`.\n\n<!-- vk-claim agent=${agent} id=${id} -->`,
      );
      const winner = activeClaim(card);
      if (winner?.id !== id) {
        rest(repo, "DELETE", `${base}/comments/${String(mine)}`);
        throw taken(winner?.agent ?? "another agent");
      }
      setStatus(card, current, "in-progress");
      setField(current.item, "Agent", `🤖 agent:${agent}`);
      gh(repo, ["issue", "edit", String(card), "--add-assignee", "@me"]);
      if (role) {
        const field = current.item.project.fields.nodes.find(({ name }) => name === "Role");
        const option = field?.options?.find(({ name }) => name.endsWith(`role:${role}`));
        setField(current.item, "Role", option?.name ?? "");
        swapLabel(card, current.labels, "role", role);
      }
    },
    move: (card, status) => {
      const current = read(card, true);
      assertMove(current.status, status);
      setStatus(card, current, status);
      if (!isHeld(status) && activeClaim(card)) {
        comment(card, `Released, now ${status}.\n\n${RELEASE}`);
      }
    },
  };
}
