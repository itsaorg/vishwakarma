// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { rest, restList } from "../github/client.js";
import { findProject, readBoardSpec } from "../github/project.js";
import type { Card, CardList, GithubRepo } from "../types/index.js";
import { plain } from "./card.js";
import { parseStatus, STATUSES } from "./status.js";

const PAGE = 100;
const TIMEOUT = 60_000;
const FIELDS = ["Status", "Priority", "Size", "Role", "Agent"];

/** Keeps the few parts of each card that count. The whole answer is about 12 KB for each card. */
const PICK = `[.[] | {
  number: .content.number, title: .content.title, url: .content.html_url,
  repo: .content.repository_url,
  labels: [.content.labels[]?.name], assignees: [.content.assignees[]?.login],
  fields: ([.fields[]? | select(.value.name.raw) | {(.name): .value.name.raw}] | add // {})
}]`;
const itemsSchema = z.array(
  z.object({
    number: z.int(),
    title: z.string(),
    url: z.string(),
    repo: z.string(),
    labels: z.array(z.string()),
    assignees: z.array(z.string()),
    fields: z.record(z.string(), z.string()),
  }),
);
const tagSchema = z.array(z.tuple([z.string(), z.string()])).min(1);
type Tag = z.infer<typeof tagSchema>;

/** Reads one page. `null` means that it is still what the ETag stands for, which costs nothing. */
function readPage(repo: GithubRepo, url: string, etag?: string) {
  const condition = etag ? ["-H", `If-None-Match: ${etag}`] : [];
  const args = ["api", "--include", ...condition, "--jq", PICK, url];
  const { code, stdout, stderr } = repo.context.exec("gh", args, repo.root, undefined, TIMEOUT);
  // gh ends with 1 for "304 Not Modified", so the status line decides.
  if (/^HTTP\/\S+ 304\b/.test(stdout)) {
    return null;
  }
  if (code !== 0) {
    throw new CliError(`gh could not read the board: ${stderr.trim() || "gh did not answer"}`);
  }
  const [head = "", ...body] = stdout.split(/\r?\n\r?\n/);
  const header = (name: string): string | undefined =>
    new RegExp(`^${name}: (.+?)\\r?$`, "im").exec(head)?.[1];
  const next = /<([^>]+)>; rel="next"/.exec(header("link") ?? "")?.[1];
  return {
    items: itemsSchema.parse(JSON.parse(body.join("\n\n"))),
    etag: header("etag") ?? null,
    after: next ? new URL(next).searchParams.get("after") : null,
  };
}

/** Finds the address that lists the cards, with the fields that count. */
function listUrl(repo: GithubRepo, owner: string, query: string): string {
  const { type } = z
    .object({ type: z.string() })
    .parse(JSON.parse(rest(repo, "GET", `users/${owner}`)));
  const { title } = readBoardSpec(repo.root);
  const number =
    repo.config?.github.project ?? findProject(repo, owner, title).project?.number ?? null;
  if (number === null) {
    throw new CliError(`${owner} has no board "${title}". Create it with: vk gh:project:init`);
  }
  const kind = type === "Organization" ? "orgs" : "users";
  const board = `${kind}/${owner}/projectsV2/${String(number)}`;
  const fields = restList(
    repo,
    `${board}/fields?per_page=${String(PAGE)}`,
    z.object({ id: z.int(), name: z.string() }),
  ).filter(({ name }) => FIELDS.includes(name));
  const ids = fields.map(({ id }) => id).join(",");
  return `${board}/items?per_page=${String(PAGE)}&q=${query}${ids ? `&fields=${ids}` : ""}`;
}

/** Reads an ETag this command gave out earlier. One for another list counts as none. */
function readTag(text: string | undefined, owner: string, query: string): Tag | null {
  if (!text) {
    return null;
  }
  let tag: Tag;
  try {
    tag = tagSchema.parse(JSON.parse(Buffer.from(text, "base64url").toString("utf8")));
  } catch {
    throw new CliError("--if-changed takes the etag of an earlier vk gh:issue:list.");
  }
  const own = tag.every(
    ([url]) =>
      [`orgs/${owner}/`, `users/${owner}/`].some((start) => url.startsWith(start)) &&
      url.includes(`/items?per_page=${String(PAGE)}&q=${query}`),
  );
  return own ? tag : null;
}

/** Lists the issues on the board, from every repo. `null` cards mean that nothing changed. */
export function listGithubCards(repo: GithubRepo, done: boolean, since?: string): CardList {
  const owner = repo.config?.github.owner ?? repo.owner;
  const query = encodeURIComponent(`is:issue is:${done ? "closed" : "open"}`);
  const known = readTag(since, owner, query);
  if (since && known?.every(([url, etag]) => readPage(repo, url, etag) === null)) {
    return { cards: null, etag: since };
  }
  const base = listUrl(repo, owner, query);
  const cards: Card[] = [];
  const tag: Tag = [];
  let url: string | null = base;
  let complete = true;
  while (url) {
    const page = readPage(repo, url);
    if (!page) {
      throw new CliError("GitHub did not send the board. Run this again.");
    }
    const { items, etag, after } = page;
    cards.push(
      ...items.map(({ fields, repo: address, ...item }) => ({
        ...item,
        repo: address.split("/").slice(-2).join("/"),
        status: parseStatus(fields.Status ?? STATUSES.backlog.label),
        priority: plain(fields.Priority),
        size: fields.Size ?? null,
        role: plain(fields.Role),
        agent: plain(fields.Agent),
      })),
    );
    if (etag) {
      tag.push([url, etag]);
    }
    // A full last page would hide a new card, because that one starts a page of its own.
    complete &&= etag !== null && (after !== null || items.length < PAGE);
    url = after ? `${base}&after=${encodeURIComponent(after)}` : null;
  }
  const etag = complete ? Buffer.from(JSON.stringify(tag)).toString("base64url") : null;
  return { cards, etag };
}
