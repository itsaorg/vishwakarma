// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Keeps every temp folder of a test run in one place, and removes it after the run. */
export default function setup(): () => void {
  const folder = mkdtempSync(path.join(tmpdir(), "vk-tests-"));
  // The workers start later and take these over. Windows reads TEMP, the others TMPDIR.
  for (const name of ["TEMP", "TMP", "TMPDIR"]) {
    process.env[name] = folder;
  }
  return () => {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      console.warn(`Could not remove ${folder}: ${String(error)}`);
    }
  };
}
