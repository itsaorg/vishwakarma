// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, statfsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";

const GIB = 1024 ** 3;

/** Every download leaves at least this much space free. */
export const MIN_FREE_BYTES = 5 * GIB;

/** Free bytes on the drive that holds a folder, even when the folder does not exist yet. */
export function freeBytes(folder: string): number {
  let dir = path.resolve(folder);
  while (!existsSync(dir) && path.dirname(dir) !== dir) {
    dir = path.dirname(dir);
  }
  const stats = statfsSync(dir);
  return stats.bavail * stats.bsize;
}

/** Refuses a download that would leave less than 5 GB free. */
export function assertSpace(bytes: number, folder: string, free = freeBytes(folder)): void {
  if (free - bytes < MIN_FREE_BYTES) {
    const gb = (value: number): string => (value / GIB).toFixed(1);
    throw new CliError(
      `Not enough disk space for ${folder}: ${gb(free)} GB is free, the download needs ${gb(bytes)} GB, and 5 GB must stay free.`,
    );
  }
}
