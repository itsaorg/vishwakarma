// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CardStatus, ClaimDetails } from "../types/index.js";

const DAY_MINUTES = 24 * 60;

/** The facts of a claim, as they are stored. Times are in milliseconds. */
type Facts = Pick<ClaimDetails, "id" | "agent" | "device" | "lease"> & { at: number; seen: number };

/** Works out when a claim runs out. Without a lease, it never does. */
export function claimDetails({ at, seen, ...facts }: Facts, now: number): ClaimDetails {
  const end = facts.lease === null ? null : seen + facts.lease * 60_000;
  return {
    ...facts,
    claimedAt: new Date(at).toISOString(),
    seenAt: new Date(seen).toISOString(),
    expiresAt: end === null ? null : new Date(end).toISOString(),
    expired: end !== null && end < now,
  };
}

/** Refuses to take over a card, unless its agent let the lease run out. */
export function assertExpired(card: number, status: CardStatus, claim: ClaimDetails | null): void {
  const id = String(card);
  const stop = (why: string): never => {
    throw new CliError(why, ExitCode.blocked);
  };
  if (status !== "in-progress") {
    stop(`Card ${id} is ${status}. Only a card in progress can be taken over.`);
  }
  if (!claim || claim.lease === null) {
    stop(
      `Card ${id} has no lease, so it does not run out. A person can free it with: vk gh:issue:move ${id} --status ready`,
    );
  } else if (!claim.expired) {
    stop(`${claim.agent} still works on card ${id}. The lease ends at ${claim.expiresAt ?? ""}.`);
  }
}

/** The answer to an agent whose claim no longer counts. */
export const lost = (card: number): CliError =>
  new CliError(
    `This claim on card ${String(card)} no longer counts. Stop the work on it.`,
    ExitCode.blocked,
  );

/** Reads the minutes of a lease. */
export function leaseMinutes(text: string): number {
  const minutes = /^\d{1,4}$/.test(text) ? Number(text) : 0;
  if (minutes < 1 || minutes > DAY_MINUTES) {
    throw new CliError(`"${text}" is not a lease. Use 1 to ${String(DAY_MINUTES)} minutes.`);
  }
  return minutes;
}

/**
 * The name of this device in a claim. Claims are public, so it is a random one, and says nothing
 * about the computer or its user.
 */
export function deviceId(home: string): string {
  const file = path.join(home, ".vishwakarma", "device");
  const read = (): string | null => {
    try {
      return /^device-[\da-f]{8}$/.exec(readFileSync(file, "utf8").trim())?.[0] ?? null;
    } catch {
      return null;
    }
  };
  const known = read();
  if (known) {
    return known;
  }
  const made = `device-${randomBytes(4).toString("hex")}`;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${made}\n`);
  return made;
}
