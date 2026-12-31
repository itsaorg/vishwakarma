// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { Board, Card, ClaimDetails } from "../types/index.js";
import { plain } from "./card.js";
import { assertExpired, claimDetails, lost } from "./lease.js";
import { withLock } from "./lock.js";
import { assertClaimable, assertMove, isHeld, parseStatus } from "./status.js";

const fileSchema = z.looseObject({
  tasks: z.array(
    z.looseObject({
      id: z.int(),
      title: z.string(),
      status: z.string().default("ready"),
      agent: z.string().nullable().default(null),
      role: z.string().nullable().default(null),
      // No defaults here: a claim writes the file back, and must not add what nobody wrote.
      priority: z.string().nullish(),
      size: z.string().nullish(),
      labels: z.array(z.string()).optional(),
      assignees: z.array(z.string()).optional(),
      body: z.string().optional(),
      claim: z
        .object({
          id: z.string(),
          agent: z.string(),
          device: z.string().nullable(),
          lease: z.number().nullable(),
          at: z.number(),
          seen: z.number(),
        })
        .optional()
        // A person can edit this file, and a broken claim must not block the whole board.
        .catch(undefined),
    }),
  ),
});
type Task = z.infer<typeof fileSchema>["tasks"][number];

/** Gives a task the shape of a card on GitHub. */
function toCard(task: Task): Card {
  return {
    repo: null,
    number: task.id,
    title: task.title,
    url: null,
    status: parseStatus(task.status),
    priority: plain(task.priority),
    size: task.size ?? null,
    role: task.role,
    agent: task.agent,
    labels: task.labels ?? [],
    assignees: task.assignees ?? [],
  };
}

/** The board of a repo without GitHub: `.agents/tasks.json`, changed under a lock file. */
export function localBoard(root: string): Board {
  const file = path.join(root, ".agents", "tasks.json");
  const lock = `${file}.lock`;
  const load = (): z.infer<typeof fileSchema> => {
    try {
      return fileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      throw new CliError(`${file} is missing or not valid.`);
    }
  };
  const read = (card: number) => {
    const data = load();
    const task = data.tasks.find(({ id }) => id === card);
    if (!task) {
      throw new CliError(`There is no task ${String(card)} in ${file}.`);
    }
    return { data, task };
  };
  const change = (card: number, edit: (task: Task) => void): void => {
    // Without the file there is nothing to lock.
    read(card);
    withLock(lock, (isMine) => {
      const { data, task } = read(card);
      edit(task);
      const partial = `${file}.${String(process.pid)}.partial`;
      try {
        writeFileSync(partial, `${JSON.stringify(data, null, 2)}\n`);
        if (!isMine()) {
          throw new CliError(`${lock} was taken over. Run this again.`, ExitCode.blocked);
        }
        renameSync(partial, file);
      } finally {
        rmSync(partial, { force: true });
      }
    });
  };
  const claimOf = (task: Task): ClaimDetails | null =>
    // An older vk changes the agent, and leaves the claim as it was.
    task.claim?.agent === task.agent ? claimDetails(task.claim, Date.now()) : null;
  return {
    status: (card) => parseStatus(read(card).task.status),
    list: (done) => ({
      cards: load()
        .tasks.map(toCard)
        .filter(({ status }) => (status === "done") === done),
      etag: null,
    }),
    view: (card) => {
      const { task } = read(card);
      const claimed = { claimedBy: task.agent, claim: claimOf(task) };
      return { ...toCard(task), body: task.body ?? "", ...claimed };
    },
    claim: (card, { agent, role, device, lease, takeOver }) => {
      const now = Date.now();
      const claim = { id: randomUUID(), agent, device, lease, at: now, seen: now };
      change(card, (task) => {
        const status = parseStatus(task.status);
        if (takeOver && status !== "ready") {
          assertExpired(card, status, claimOf(task));
        } else {
          assertClaimable(status);
        }
        Object.assign(task, { status: "in-progress", agent, role: role ?? null, claim });
      });
      return claimDetails(claim, now);
    },
    renew: (card, id) => {
      const now = Date.now();
      change(card, (task) => {
        if (task.claim?.id !== id || !isHeld(parseStatus(task.status))) {
          throw lost(card);
        }
        if (task.claim.lease === null) {
          throw new CliError(`The claim on card ${String(card)} has no lease to renew.`);
        }
        task.claim.seen = now;
      });
      const { claim } = read(card).task;
      if (claim?.id !== id) {
        throw lost(card);
      }
      return claimDetails(claim, now);
    },
    move: (card, status) => {
      change(card, (task) => {
        assertMove(parseStatus(task.status), status);
        task.status = status;
        if (!isHeld(status)) {
          task.agent = null;
          delete task.claim;
        }
      });
    },
  };
}
