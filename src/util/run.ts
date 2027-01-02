// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import type { Run, Shell } from "../types/index.js";

/** Runs a program a person can watch. Its output goes to stderr, so stdout stays clean. */
export const run: Run = ([file, ...args], cwd, env) => {
  const result = spawnSync(file, args, {
    cwd,
    ...(env === undefined ? {} : { env }),
    stdio: ["inherit", 2, 2],
  });
  return result.error ? null : result.status;
};

/** Runs a command line from the repo's config the way npm runs a script. */
export const shell: Shell = (command, cwd) => {
  const result = spawnSync(command, { cwd, shell: true, stdio: ["inherit", 2, 2] });
  return result.error ? null : result.status;
};
