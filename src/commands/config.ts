// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { loadConfig, parseConfig } from "../config/load.js";
import { starterConfig } from "../config/starter.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `vk config validate`: checks the config and says which file it used. */
export function validateConfig(context: CliContext): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, source, file, warnings } = loadConfig(root);
  if (!config) {
    throw new CliError(`No config found in ${root}. Create one with vk config init.`);
  }
  return {
    data: { valid: true, source, file, config },
    text: [`${file ?? ""} is valid.`],
    warnings,
  };
}

/** `vk config init`: writes a first `.devenv/devenv.json` and never replaces one. */
export async function initConfig(
  context: CliContext,
  options: GlobalOptions,
  ask: (message: string, fallback: string) => Promise<string>,
): Promise<CommandResult> {
  const root = findRepoRoot(context.cwd);
  const existing = loadConfig(root);
  if (existing.config) {
    return {
      data: { created: false, file: existing.file },
      text: [`${existing.file ?? ""} already exists. Nothing was changed.`],
      warnings: existing.warnings,
    };
  }
  const draft = starterConfig(root);
  if (context.interactive && !options.yes && !options.json && !options.dryRun) {
    draft.name = await ask("Name of the repo", draft.name);
  } else if (!options.yes && !options.dryRun) {
    throw new CliError("Pass --yes to write the config without a prompt, or --dry-run to see it.");
  }

  const file = path.join(root, ".devenv", "devenv.json");
  parseConfig(draft, file);
  const content = `${JSON.stringify(draft, null, 2)}\n`;
  if (!options.dryRun) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content, { flag: "wx" });
  }
  return {
    data: { created: !options.dryRun, dryRun: options.dryRun, file, config: draft },
    text: options.dryRun ? [`Would write ${file}:`, content.trimEnd()] : [`Wrote ${file}.`],
  };
}
