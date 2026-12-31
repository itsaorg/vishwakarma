// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Gives a test run its own temp folder, without the Git settings of a hook, and deletes it. */
export default function setup(): () => void {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-tests-")));
  for (const name of ["TMPDIR", "TEMP", "TMP"]) {
    process.env[name] = folder;
  }
  // A commit in a worktree runs the tests with GIT_DIR set, so `git init` in a temp folder would
  // change this repo instead.
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("GIT_")) Reflect.deleteProperty(process.env, key);
  }
  return () => {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      console.warn(`Could not delete ${folder}: ${(error as Error).message}`);
    }
  };
}
