// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { byPriority, matches } from "../board/card.js";
import { parseStatus } from "../board/status.js";
import { CliError } from "../cli/cli-error.js";
import { resolveLogin } from "../github/client.js";
import type { Card, CardFilter, ClaimDetails, CliContext, CommandResult } from "../types/index.js";
import { cardNumber, openBoard } from "./github.js";

/** One line about a card, for people. */
function describe(card: Card): string {
  const { repo, number, title, status, priority, role, agent } = card;
  const extra = [priority, role, agent].filter(Boolean).join(", ");
  return `${status.padEnd(11)} ${repo ?? ""}#${String(number)} ${title}${extra ? ` (${extra})` : ""}`;
}

/** Who has a card, on which device, and whether the agent still shows up. */
function describeClaim(agent: string, claim: ClaimDetails | null): string {
  const device = claim?.device ? ` on ${claim.device}` : "";
  const lease = claim?.expiresAt
    ? `, lease ${claim.expired ? "ended" : "ends"} at ${claim.expiresAt}`
    : "";
  return `Claimed by ${agent}${device}${lease}`;
}

/** `vk gh:issue:list` */
export function cardList(
  {
    ifChanged,
    status,
    assignee,
    ...rest
  }: Omit<CardFilter, "status"> & {
    status?: string;
    ifChanged?: string;
  },
  context: CliContext,
): CommandResult {
  const filter: CardFilter = {
    ...rest,
    ...(status ? { status: parseStatus(status) } : {}),
    ...(assignee === undefined ? {} : { assignee: resolveLogin(context, assignee) }),
  };
  const { cards, etag } = openBoard(context).list(filter.status === "done", ifChanged);
  if (!cards) {
    return { data: { changed: false, etag }, text: ["Nothing changed on the board."] };
  }
  const found = cards.filter((card) => matches(card, filter)).sort(byPriority);
  return {
    data: { changed: true, etag, cards: found },
    text: found.length > 0 ? found.map(describe) : ["No card matches."],
  };
}

/** `vk gh:issue:view` */
export function cardView(
  text: string,
  { repo }: { repo?: string },
  context: CliContext,
): CommandResult {
  if (repo !== undefined && !/^[\w.-]+$/.test(repo)) {
    throw new CliError(`"${repo}" is not the name of a repo. Leave the owner out.`);
  }
  const card = openBoard(context, repo).view(cardNumber(text));
  return {
    data: { card },
    text: [
      describe(card),
      ...(card.url ? [card.url] : []),
      ...(card.claimedBy ? [describeClaim(card.claimedBy, card.claim)] : []),
      ...(card.body ? ["", card.body] : []),
    ],
  };
}
