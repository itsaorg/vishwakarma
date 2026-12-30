// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import type { AliasResult, CliContext } from "../types/index.js";
import { findCommand } from "../util/find-command.js";

const MARKER = "vishwakarma devenv alias";

/** The files that made up the alias. Windows had all three. */
const FILES = ["devenv", "devenv.cmd", "devenv.ps1"];

/** Tells whether a file is an alias this package wrote. */
function isOurs(file: string): boolean {
  return readFileSync(file, "utf8").slice(0, 200).includes(MARKER);
}

/** Removes the `devenv` command that vk 0.2 could add, and leaves any other `devenv` alone. */
export function removeAlias(context: CliContext, dryRun: boolean): AliasResult {
  const found = findCommand(context.env, context.platform, "devenv");
  if (!found || !isOurs(found)) {
    return {
      status: "unchanged",
      directory: null,
      files: [],
      reason: "The devenv alias is not installed.",
    };
  }
  const directory = path.dirname(found);
  const files = FILES.map((name) => path.join(directory, name)).filter(
    (file) => existsSync(file) && isOurs(file),
  );
  if (!dryRun) {
    files.forEach((file) => {
      rmSync(file);
    });
  }
  return { status: "removed", directory, files, reason: "The devenv alias is removed." };
}
