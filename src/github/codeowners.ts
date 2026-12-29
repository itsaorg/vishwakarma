// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

const HEADER = "# Written by vk gh:codeowners from github.codeowners in devenv.json.";

/** `vk gh:codeowners`: writes `.github/CODEOWNERS` from the config. */
export function codeowners(context: CliContext, options: GlobalOptions): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, warnings } = loadConfig(root);
  const owners = Object.entries(config?.github.codeowners ?? {});
  if (owners.length === 0) {
    throw new CliError('Add github.codeowners to devenv.json first, for example { "*": ["@me"] }.');
  }
  const file = path.join(root, ".github", "CODEOWNERS");
  const text = `${HEADER}\n${owners.map(([item, names]) => `${item} ${names.join(" ")}`).join("\n")}\n`;
  const current = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (current !== null && !current.startsWith(HEADER)) {
    throw new CliError(
      `${file} was written by hand and is kept. Remove it first.`,
      ExitCode.blocked,
    );
  }
  const changed = current !== text;
  if (changed && !options.dryRun) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  const verb = changed ? (options.dryRun ? "Would write" : "Wrote") : "Up to date:";
  return {
    data: { file, changed, dryRun: options.dryRun },
    text: [`${verb} ${file}`],
    warnings,
  };
}
