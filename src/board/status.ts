// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CardStatus } from "../types/index.js";

/** Each status, its name on the board, and where a card may go from there. */
export const STATUSES: Record<CardStatus, { label: string; next: CardStatus[] }> = {
  backlog: { label: "📋 Backlog", next: ["ready", "blocked"] },
  ready: { label: "🚦 Ready", next: ["in-progress", "backlog", "blocked"] },
  "in-progress": { label: "🚧 In Progress", next: ["in-review", "ready", "blocked"] },
  "in-review": { label: "👀 In Review", next: ["done", "in-progress", "blocked"] },
  blocked: { label: "🚫 Blocked", next: ["ready", "in-progress", "backlog"] },
  done: { label: "✅ Done", next: ["ready"] },
};

/** Reads a status from its id or its name on the board. */
export function parseStatus(text: string): CardStatus {
  const found = Object.entries(STATUSES).find(([id, { label }]) => id === text || label === text);
  if (!found) {
    throw new CliError(`"${text}" is not a status. Use ${Object.keys(STATUSES).join(", ")}.`);
  }
  return found[0] as CardStatus;
}

/** Refuses a move the state machine does not have. */
export function assertMove(from: CardStatus, to: CardStatus): void {
  if (from !== to && !STATUSES[from].next.includes(to)) {
    throw new CliError(
      `A card cannot go from ${from} to ${to}. It can go to ${STATUSES[from].next.join(", ")}.`,
      ExitCode.blocked,
    );
  }
}

/** Refuses a claim on a card that is not ready. */
export function assertClaimable(status: CardStatus): void {
  if (status !== "ready") {
    throw new CliError(
      `This card is ${status}, not ready, so it cannot be claimed.`,
      ExitCode.blocked,
    );
  }
}

/** Whether a card in this status is held by the agent that claimed it. */
export const isHeld = (status: CardStatus): boolean =>
  !["backlog", "ready", "done"].includes(status);
