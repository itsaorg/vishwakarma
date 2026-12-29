// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import type { Run } from "../types/index.js";

/** Runs a program a person can watch. Its output goes to stderr, so stdout stays clean. */
export const run: Run = ([file, ...args], cwd) => {
  const result = spawnSync(file, args, { cwd, stdio: ["inherit", 2, 2] });
  return result.error ? null : result.status;
};
