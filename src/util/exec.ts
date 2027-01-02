// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import type { Exec } from "../types/index.js";

/** Runs a program without a shell and captures its output. */
export const exec: Exec = (file, args, cwd, input, timeoutMs = 15_000, env) => {
  const result = spawnSync(file, args, {
    cwd,
    ...(input === undefined ? {} : { input }),
    ...(env === undefined ? {} : { env }),
    encoding: "utf8",
    windowsHide: true,
    timeout: timeoutMs,
  });
  // A program that is missing leaves both out, whatever the types of Node.js say.
  const { stdout, stderr } = result as { stdout?: string | null; stderr?: string | null };
  return {
    code: result.error ? null : result.status,
    stdout: stdout ?? "",
    stderr: stderr ?? "",
  };
};
