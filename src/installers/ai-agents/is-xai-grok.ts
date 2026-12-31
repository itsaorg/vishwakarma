// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readLauncher } from "./is-from-package.js";

/**
 * Tells xAI's `grok` from the community packages that use the same command name.
 * Those come from npm, so the file, or the launcher npm wrote, points into `node_modules`.
 */
export function isXaiGrok(file: string): boolean {
  try {
    const text = readLauncher(file);
    return !/node_modules/.test(text) || /node_modules[\\/]+@xai-official[\\/]/.test(text);
  } catch {
    return false;
  }
}
