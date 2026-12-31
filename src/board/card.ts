// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Card, CardFilter } from "../types/index.js";

const PRIORITIES = ["critical", "high", "medium", "low"];

/** Turns the name of a board option into a plain word: `🤖 agent:claude` is `claude`. */
export function plain(option: string | null | undefined): string | null {
  const word = option
    ?.replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^(?:agent|role):/, "")
    .toLowerCase();
  return word ? word : null;
}

/** GitHub ignores the case of a login. */
const sameLogin = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Whether a card passes every filter that was given. A repo can be `app` or `acme/app`. */
export function matches(card: Card, { status, role, agent, repo, assignee }: CardFilter): boolean {
  return (
    (!status || card.status === status) &&
    (!role || card.role === role) &&
    (!agent || card.agent === agent) &&
    (!assignee || card.assignees.some((login) => sameLogin(login, assignee))) &&
    (!repo || card.repo === repo || card.repo?.split("/")[1] === repo)
  );
}

/** The most urgent card first, then by repo and number. */
export function byPriority(a: Card, b: Card): number {
  const rank = ({ priority }: Card): number => {
    const at = PRIORITIES.indexOf(priority ?? "");
    return at === -1 ? PRIORITIES.length : at;
  };
  return rank(a) - rank(b) || (a.repo ?? "").localeCompare(b.repo ?? "") || a.number - b.number;
}
