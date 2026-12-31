// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { gh, graphql, rest, restList } from "../github/client.js";
import { findProject, readBoardSpec } from "../github/project.js";
import type { Board, CardStatus, ClaimDetails, GithubRepo } from "../types/index.js";
import { plain } from "./card.js";
import { listGithubCards } from "./github-list.js";
import { assertExpired, claimDetails, lost } from "./lease.js";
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

const optionValue = z.object({ name: z.string().optional() }).nullable();
const detailsSchema = z.object({
  repository: z.object({
    issue: z
      .object({
        title: z.string(),
        url: z.string(),
        body: z.string(),
        labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
        assignees: z.object({ nodes: z.array(z.object({ login: z.string() })) }),
        projectItems: z.object({
          nodes: z.array(
            z.object({
              project: z.object({ number: z.int() }),
              status: optionValue,
              priority: optionValue,
              size: optionValue,
              role: optionValue,
              agent: optionValue,
            }),
          ),
        }),
      })
      .nullable(),
  }),
});

const DETAILS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $number) {
    title url body
    labels(first: 100) { nodes { name } }
    assignees(first: 20) { nodes { login } }
    projectItems(first: 20, includeArchived: true) { nodes {
      project { number }
      status: fieldValueByName(name: "Status") { ...option }
      priority: fieldValueByName(name: "Priority") { ...option }
      size: fieldValueByName(name: "Size") { ...option }
      role: fieldValueByName(name: "Role") { ...option }
      agent: fieldValueByName(name: "Agent") { ...option }
    } }
  } }
}
fragment option on ProjectV2ItemFieldSingleSelectValue { name }`;

const commentSchema = z.object({
  id: z.int(),
  body: z.string(),
  author_association: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
type Claim = Pick<ClaimDetails, "id" | "agent" | "device" | "lease"> & {
  comment: number;
  body: string;
  at: number;
  seen: number;
};
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const CLAIM = /<!-- vk-claim agent=(\S+) id=(\S+) -->/;
/** A marker of its own, so that vk 0.3 still understands the claim above it. */
const LEASE = /<!-- vk-lease device=(\S+) minutes=(\d+|none) renewed=(\d+) -->/;
const RELEASE = "<!-- vk-release -->";
/**
 * A claim takes seconds. A card that is still ready this long after its claim comment belongs to
 * nobody: GitHub failed halfway, or somebody dragged the card back on the board.
 */
const LEFTOVER_MS = 10 * 60_000;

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

  const missing = (card: number, hasIssue: boolean): CliError => {
    const id = String(card);
    return new CliError(
      hasIssue
        ? `Issue ${id} is not on the board. Put it there with: vk gh:issue:move ${id} --status ready`
        : `There is no issue ${id}.`,
    );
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
      throw missing(card, issue !== null);
    }
    const status = parseStatus(item.fieldValueByName?.name ?? STATUSES.backlog.label);
    return { item, status, labels: issue.labels.nodes.map(({ name }) => name) };
  };

  /** The claims since the last release, from trusted accounts. The first one counts. */
  const claimsOf = (card: number): Claim[] => {
    const url = `${base}/${String(card)}/comments?per_page=100`;
    const comments = restList(repo, url, commentSchema)
      .filter(({ author_association: role }) => TRUSTED.includes(role))
      .sort((a, b) => a.id - b.id);
    let claims: Claim[] = [];
    for (const { id: comment, body, created_at: at, updated_at: seen } of comments) {
      const [, agent, id] = CLAIM.exec(body) ?? [];
      const [, device = null, minutes] = LEASE.exec(body) ?? [];
      if (body.includes(RELEASE)) {
        claims = [];
      } else if (agent && id) {
        const lease = minutes === undefined || minutes === "none" ? null : Number(minutes);
        const times = { at: Date.parse(at), seen: Date.parse(seen) };
        claims.push({ comment, body, agent, id, device, lease, ...times });
      }
    }
    return claims;
  };

  const detailsOf = ({ id, agent, device, lease, at, seen }: Claim, now: number): ClaimDetails =>
    claimDetails({ id, agent, device, lease, at, seen }, now);

  const uncomment = (comment: number): void => {
    rest(repo, "DELETE", `${base}/comments/${String(comment)}`);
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

  const comment = (card: number, body: string): { id: number; at: number } => {
    const made = rest(repo, "POST", `${base}/${String(card)}/comments`, { body });
    const { id, created_at: at } = commentSchema
      .pick({ id: true, created_at: true })
      .parse(JSON.parse(made));
    return { id, at: Date.parse(at) };
  };

  /**
   * Gives a card back after a claim that failed halfway. The comment goes last: until then nobody
   * else can claim the card. Without an answer from GitHub, the next claim clears the leftover.
   */
  const undoClaim = (card: number, mine: number, won: boolean): void => {
    try {
      // Before the claim has won, the status can be the work of the agent that did win.
      const now = won ? read(card) : null;
      if (now?.status === "in-progress") {
        setStatus(card, now, "ready");
      }
      uncomment(mine);
    } catch {
      repo.context.stderr(
        `The claim could not be undone. If the card stays in progress, run: vk gh:issue:move ${String(card)} --status ready\n`,
      );
    }
  };

  return {
    status: (card) => read(card).status,
    list: (done, since) => listGithubCards(repo, done, since),
    view: (card) => {
      const variables = { owner: repo.owner, name: repo.repo, number: card };
      const { issue } = graphql(repo, DETAILS, variables, detailsSchema).repository;
      const wanted = repo.config?.github.project;
      const item = issue?.projectItems.nodes.find(
        ({ project }) => wanted === undefined || project.number === wanted,
      );
      if (!issue || !item) {
        throw missing(card, issue !== null);
      }
      const [holder] = claimsOf(card);
      return {
        repo: `${repo.owner}/${repo.repo}`,
        number: card,
        title: issue.title,
        url: issue.url,
        status: parseStatus(item.status?.name ?? STATUSES.backlog.label),
        priority: plain(item.priority?.name),
        size: item.size?.name ?? null,
        role: plain(item.role?.name),
        agent: plain(item.agent?.name),
        labels: issue.labels.nodes.map(({ name }) => name),
        assignees: issue.assignees.nodes.map(({ login }) => login),
        body: issue.body,
        claimedBy: holder?.agent ?? null,
        claim: holder ? detailsOf(holder, Date.now()) : null,
      };
    },
    claim: (card, { agent, role, device, lease, takeOver }) => {
      const current = read(card);
      const isTakeOver = takeOver && current.status !== "ready";
      if (!isTakeOver) {
        assertClaimable(current.status);
      }
      const taken = (by: string): CliError =>
        new CliError(`Issue ${String(card)} is already claimed by ${by}.`, ExitCode.blocked);
      /** Claims that no longer count: leftovers, and on a take-over the one that ran out. */
      const isDead = (claim: Claim, at: number, now: number): boolean =>
        isTakeOver && at === 0 ? detailsOf(claim, now).expired : now - claim.at > LEFTOVER_MS;
      const before = claimsOf(card);
      if (isTakeOver) {
        const [holder] = before;
        const details = holder ? detailsOf(holder, Date.now()) : null;
        assertExpired(card, current.status, details);
      }
      const active = before.find((claim, at) => !isDead(claim, at, Date.now()));
      if (active) {
        throw taken(active.agent);
      }
      const id = randomUUID();
      const minutes = lease === null ? "none" : String(lease);
      const mine = comment(
        card,
        `Claimed by \`${agent}\`.\n\n<!-- vk-claim agent=${agent} id=${id} -->\n<!-- vk-lease device=${device} minutes=${minutes} renewed=0 -->`,
      );
      let won = false;
      try {
        // GitHub's own clock decides what is old, because the one of this machine can be wrong.
        // An agent that renewed its claim in the meantime keeps the card.
        const now = claimsOf(card);
        const winner = now.find((claim, at) => !isDead(claim, at, mine.at));
        if (winner?.id !== id) {
          uncomment(mine.id);
          throw taken(winner?.agent ?? "another agent");
        }
        now.slice(0, now.indexOf(winner)).forEach((claim) => {
          uncomment(claim.comment);
        });
        const [first] = claimsOf(card);
        if (first?.id !== id) {
          uncomment(mine.id);
          throw taken(first?.agent ?? "another agent");
        }
        won = true;
        setStatus(card, current, "in-progress");
        setField(current.item, "Agent", `🤖 agent:${agent}`);
        gh(repo, ["issue", "edit", String(card), "--add-assignee", "@me"]);
        if (role) {
          const field = current.item.project.fields.nodes.find(({ name }) => name === "Role");
          const option = field?.options?.find(({ name }) => name.endsWith(`role:${role}`));
          setField(current.item, "Role", option?.name ?? "");
          swapLabel(card, current.labels, "role", role);
        }
      } catch (error) {
        if (!(error instanceof CliError && error.exitCode === ExitCode.blocked)) {
          undoClaim(card, mine.id, won);
        }
        throw error;
      }
      const times = { at: mine.at, seen: mine.at };
      return claimDetails({ id, agent, device, lease, ...times }, mine.at);
    },
    renew: (card, id) => {
      const holder = (): Claim => {
        const [first] = claimsOf(card);
        if (first?.id !== id) {
          throw lost(card);
        }
        return first;
      };
      const { comment: at, body, lease } = holder();
      if (!isHeld(read(card).status)) {
        throw lost(card);
      }
      const next = body.replace(
        LEASE,
        (_all, name: string, minutes: string, count: string) =>
          `<!-- vk-lease device=${name} minutes=${minutes} renewed=${String(Number(count) + 1)} -->`,
      );
      if (lease === null) {
        throw new CliError(`The claim on card ${String(card)} has no lease to renew.`);
      }
      try {
        rest(repo, "PATCH", `${base}/comments/${String(at)}`, { body: next });
      } catch (error) {
        // The comment is gone when somebody took the card over a moment ago.
        holder();
        throw error;
      }
      const renewed = holder();
      return detailsOf(renewed, renewed.seen);
    },
    move: (card, status) => {
      const current = read(card, true);
      assertMove(current.status, status);
      setStatus(card, current, status);
      if (!isHeld(status) && claimsOf(card).length > 0) {
        comment(card, `Released, now ${status}.\n\n${RELEASE}`);
      }
    },
  };
}
