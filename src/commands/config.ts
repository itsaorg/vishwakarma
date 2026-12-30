// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { configFile } from "../config/files.js";
import { loadConfig, parseConfig } from "../config/load.js";
import { applyMigration, planMigration } from "../config/migrate.js";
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

/** `vk config init`: writes a first `.vishwakarma/vk.json` and never replaces one. */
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

  const file = configFile(root);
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

/** `vk config migrate`: moves the config of vk 0.2 to `.vishwakarma/vk.json`. */
export async function migrateConfig(
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const plan = planMigration(findRepoRoot(context.cwd));
  if (!plan) {
    return {
      data: { migrated: false },
      text: ["This repo has no config in the old place. Nothing was changed."],
    };
  }
  const steps = [
    ...(plan.content === null ? [] : [`Write ${plan.target}`]),
    ...(plan.oldFile ? [`Delete ${plan.oldFile}`] : []),
    ...(plan.manifest ? [`Remove the "devenv" key from ${plan.manifest}`] : []),
  ];
  const data = { target: plan.target, steps, dryRun: options.dryRun };
  const list = steps.map((step) => `  ${step}`);
  if (options.dryRun) {
    return { data: { ...data, migrated: false }, text: ["Would do this:", ...list] };
  }
  if (!options.yes) {
    if (!context.interactive || options.json) {
      throw new CliError("Pass --yes to move the config without a prompt, or --dry-run.");
    }
    if (!(await confirm(`${steps.join(". ")}. Go on?`))) {
      return { data: { ...data, migrated: false }, text: ["Nothing was changed."] };
    }
  }
  applyMigration(plan);
  return {
    data: { ...data, migrated: true },
    text: ["Done:", ...list, "Commit the change, and update docs that name the old file."],
  };
}
