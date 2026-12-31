// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";

/** A change takes milliseconds, so a lock this old is a leftover whatever its process does. */
const OLD_MS = 60_000;
/** A process of WSL or a container is unknown here, so its lock gets this long in any case. */
const YOUNG_MS = 5_000;

/** Whether a process of this machine still runs. Without the right to ask, it does. */
function runs(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

/** Reads a lock that nobody uses any more, or null when it is in use or gone. */
function readLeftover(lock: string): string | null {
  try {
    const text = readFileSync(lock, "utf8");
    const age = Date.now() - statSync(lock).mtimeMs;
    const pid = Number.parseInt(text, 10);
    const dead = Number.isInteger(pid) && pid > 0 && !runs(pid);
    return age > OLD_MS || (dead && age > YOUNG_MS) ? text : null;
  } catch {
    return null;
  }
}

/**
 * Moves a leftover lock out of the way. Another process can do the same a moment earlier and lock
 * again, so the file is checked once it is moved, and a lock in use is put back.
 */
function clearLeftover(lock: string, leftover: string): void {
  const aside = `${lock}.${randomUUID()}`;
  try {
    renameSync(lock, aside);
  } catch {
    return;
  }
  try {
    const moved = readFileSync(aside, "utf8");
    if (moved !== leftover) {
      writeFileSync(lock, moved, { flag: "wx" });
    }
  } catch {
    // Somebody locked again already. The owner of the moved lock sees that before it saves.
  } finally {
    rmSync(aside, { force: true });
  }
}

/**
 * Does something while no other process can. `isMine` says whether the lock is still there, and
 * has to be asked right before the change is saved.
 */
export function withLock<T>(lock: string, work: (isMine: () => boolean) => T): T {
  const mine = `${String(process.pid)} ${randomUUID()}`;
  const take = (): boolean => {
    try {
      writeFileSync(lock, mine, { flag: "wx" });
      return true;
    } catch {
      return false;
    }
  };
  const isMine = (): boolean => {
    try {
      return readFileSync(lock, "utf8") === mine;
    } catch {
      return false;
    }
  };
  if (!take()) {
    const leftover = readLeftover(lock);
    if (leftover !== null) {
      clearLeftover(lock, leftover);
    }
    if (leftover === null || !take()) {
      throw new CliError(
        `${lock} exists, so another agent is changing the tasks.`,
        ExitCode.blocked,
      );
    }
  }
  try {
    return work(isMine);
  } finally {
    if (isMine()) {
      rmSync(lock, { force: true });
    }
  }
}
