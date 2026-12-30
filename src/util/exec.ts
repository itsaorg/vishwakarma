// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import type { Exec } from "../types/index.js";

/** Runs a program without a shell and captures its output. */
export const exec: Exec = (file, args, cwd, input, timeoutMs = 15_000) => {
  const result = spawnSync(file, args, {
    cwd,
    ...(input === undefined ? {} : { input }),
    encoding: "utf8",
    windowsHide: true,
    timeout: timeoutMs,
  });
  return {
    code: result.error ? null : result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
};
