// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { Board } from "../types/index.js";
import { assertClaimable, assertMove, isHeld, parseStatus } from "./status.js";

const fileSchema = z.looseObject({
  tasks: z.array(
    z.looseObject({
      id: z.int(),
      title: z.string(),
      status: z.string().default("ready"),
      agent: z.string().nullable().default(null),
      role: z.string().nullable().default(null),
    }),
  ),
});
type Task = z.infer<typeof fileSchema>["tasks"][number];

/** The board of a repo without GitHub: `.agents/tasks.json`, changed under a lock file. */
export function localBoard(root: string): Board {
  const file = path.join(root, ".agents", "tasks.json");
  const lock = `${file}.lock`;
  const read = (card: number) => {
    let data: z.infer<typeof fileSchema>;
    try {
      data = fileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      throw new CliError(`${file} is missing or not valid.`);
    }
    const task = data.tasks.find(({ id }) => id === card);
    if (!task) {
      throw new CliError(`There is no task ${String(card)} in ${file}.`);
    }
    return { data, task };
  };
  const change = (card: number, edit: (task: Task) => void): void => {
    mkdirSync(path.dirname(file), { recursive: true });
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
    } catch {
      throw new CliError(
        `${lock} exists, so another agent is changing the tasks.`,
        ExitCode.blocked,
      );
    }
    try {
      const { data, task } = read(card);
      edit(task);
      const partial = `${file}.partial`;
      writeFileSync(partial, `${JSON.stringify(data, null, 2)}\n`);
      renameSync(partial, file);
    } finally {
      rmSync(lock, { force: true });
    }
  };
  return {
    status: (card) => parseStatus(read(card).task.status),
    claim: (card, { agent, role }) => {
      change(card, (task) => {
        assertClaimable(parseStatus(task.status));
        Object.assign(task, { status: "in-progress", agent, role: role ?? null });
      });
    },
    move: (card, status) => {
      change(card, (task) => {
        assertMove(parseStatus(task.status), status);
        task.status = status;
        if (!isHeld(status)) {
          task.agent = null;
        }
      });
    },
  };
}
