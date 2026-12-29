// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, realpathSync, statSync } from "node:fs";

/** npm's own launchers are a few hundred bytes. A real program is far larger. */
const MAX_LAUNCHER_BYTES = 64 * 1024;

/**
 * Tells xAI's `grok` from the community packages that use the same command name.
 * Those come from npm, so the file, or the launcher npm wrote, points into `node_modules`.
 */
export function isXaiGrok(file: string): boolean {
  try {
    const real = realpathSync(file);
    const text =
      statSync(real).size <= MAX_LAUNCHER_BYTES ? `${real}\n${readFileSync(real, "utf8")}` : real;
    return !/node_modules/.test(text) || /node_modules[\\/]+@xai-official[\\/]/.test(text);
  } catch {
    return false;
  }
}
