// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import { ExitCode } from "../cli/exit-code.js";
import type { LocalInstall } from "../types/index.js";

/** Marks a process that was already handed off, so it never happens twice. */
export const HANDOFF_ENV = "VK_HANDOFF";

/** Runs the pinned copy with the same arguments and returns its exit code. */
export function runLocal(install: LocalInstall, args: string[], env: NodeJS.ProcessEnv): number {
  const result = spawnSync(process.execPath, [install.main, ...args], {
    stdio: "inherit",
    env: { ...env, [HANDOFF_ENV]: "1" },
  });
  if (result.error) {
    process.stderr.write(`Could not start ${install.main}: ${result.error.message}\n`);
  }
  return result.status ?? ExitCode.error;
}
