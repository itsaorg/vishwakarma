// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Gives a test run its own temp folder, and deletes it afterwards. */
export default function setup(): () => void {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-tests-")));
  for (const name of ["TMPDIR", "TEMP", "TMP"]) {
    process.env[name] = folder;
  }
  return () => {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      console.warn(`Could not delete ${folder}: ${(error as Error).message}`);
    }
  };
}
