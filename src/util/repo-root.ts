// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { configFile, oldConfigFile } from "../config/files.js";

/** Finds the nearest folder with `.git` or a config, or falls back to the start folder. */
export function findRepoRoot(start: string): string {
  let dir = path.resolve(start);
  for (;;) {
    if (
      existsSync(path.join(dir, ".git")) ||
      existsSync(configFile(dir)) ||
      existsSync(oldConfigFile(dir))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return path.resolve(start);
    }
    dir = parent;
  }
}
