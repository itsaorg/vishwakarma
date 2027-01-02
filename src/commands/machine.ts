// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { profileHardware } from "../hardware/profile.js";
import { getInstaller, selectInstallers } from "../installers/registry.js";
import { runInstallers } from "../installers/run.js";
import { freeBytes } from "../provisioner/disk.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  InstallContext,
  Installer,
  InstallerResult,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

export const MARKS: Record<InstallerResult["status"], string> = {
  present: "✅",
  installed: "✅",
  updated: "✅",
  removed: "🗑️ ",
  planned: "➡️ ",
  missing: "➖",
  skipped: "➖",
  manual: "👉",
  failed: "❌",
};

/** Installers named by id, or the profile plus the tools this repo lists. */
function select(
  action: "install" | "update",
  ids: string[],
  profile: "base" | "full",
  tools: string[],
): Installer[] {
  if (ids.length === 0) {
    return selectInstallers(profile, tools);
  }
  return action === "install" ? selectInstallers("none", ids) : [...new Set(ids)].map(getInstaller);
}

/** `vk machine install | update`: sets up the tools of this machine and repo. */
export async function machine(
  action: "install" | "update",
  request: { ids: string[]; profile: string },
  cli: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const { ids, profile } = request;
  if (profile !== "base" && profile !== "full") {
    throw new CliError(`"${profile}" is not a profile. Use base or full.`);
  }
  const { config, warnings } = loadConfig(findRepoRoot(cli.cwd));
  const named = [...ids, ...(config?.tools ?? [])];
  const chosen = select(action, ids, profile, config?.tools ?? []).filter(
    ({ id, forPeople }) => !forPeople || !cli.env.CI || named.includes(id),
  );
  const context: InstallContext = {
    cli,
    options,
    confirm,
    runtimes: config?.runtimes ?? {},
    modelTier: chosen.some(({ minTier, notes }) => minTier ?? notes)
      ? profileHardware(cli).modelTier
      : 0,
    arch: process.arch,
    freeBytes,
  };

  if (!options.dryRun && !options.yes) {
    if (!cli.interactive || options.json) {
      throw new CliError(`Pass --yes to ${action} without a prompt, or --dry-run to see the plan.`);
    }
    const wanted = action === "install" ? "missing" : "present";
    const titles = chosen
      .filter(({ minTier = 0 }) => context.modelTier >= minTier)
      .filter((item) => item.detect(context).some(({ status }) => status === wanted))
      .map(({ title }) => title);
    if (titles.length === 0) {
      const text = action === "install" ? "Everything is already installed." : "Nothing to update.";
      return { data: { results: [] }, text: [text], warnings };
    }
    const verb = action === "install" ? "Install" : "Update";
    if (!(await confirm(`${verb} ${titles.join(", ")}?`))) {
      return { data: { results: [] }, text: ["Nothing was changed."], warnings };
    }
  }

  const results = await runInstallers(chosen, action, context);
  return {
    data: { results, dryRun: options.dryRun },
    text: results.flatMap(({ id, status, parts, notes }) => [
      ...(parts.length === 0 ? [`${MARKS[status]} ${id}: ${status}`] : []),
      ...parts.map(
        (part) =>
          `${MARKS[part.status]} ${part.name === id ? id : `${id} (${part.name})`}: ${part.status}, ${part.detail}`,
      ),
      ...notes.map((note) => `     ${note}`),
    ]),
    warnings,
    exitCode: results.some(({ status }) => status === "failed") ? ExitCode.error : ExitCode.success,
  };
}
