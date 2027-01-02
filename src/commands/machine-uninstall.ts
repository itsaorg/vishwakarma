// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { mayInstallGlobally } from "../installers/apply-part.js";
import { locate } from "../installers/find-part.js";
import { takeInventory } from "../installers/inventory.js";
import { getInstaller, INSTALLERS } from "../installers/registry.js";
import { isKeptByWindows, PROTECTED, removalOf } from "../installers/removal.js";
import { statusOf } from "../installers/run.js";
import { npmRun } from "../npm/client.js";
import { freeBytes } from "../provisioner/disk.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  InstallContext,
  Installer,
  PartResult,
  PartState,
  ToolPart,
} from "../types/index.js";
import { MARKS } from "./machine.js";

const LEFT_BEHIND =
  "Files and settings of an app can stay behind, for example in your home folder.";

interface Step {
  id: string;
  part: ToolPart;
  result: PartResult;
  command: [string, ...string[]] | null;
}

/** How a person removes what no package manager reports. */
function byHand(part: ToolPart, { source }: PartState, cli: CliContext): string {
  const { page } = part;
  const { platform } = cli;
  if (isKeptByWindows(part, cli)) {
    return "Windows does not allow removing it on this computer. Microsoft allows that only in the European Economic Area.";
  }
  const where =
    platform === "win32"
      ? "Settings, Apps, Installed apps"
      : platform === "darwin"
        ? "the Applications folder in Finder"
        : "the way it was installed";
  const why =
    source === "store"
      ? "It came from the Microsoft Store"
      : "No package manager reports it, so vk does not touch it";
  return `${why}. Remove it by hand: ${where}. Help: ${page}`;
}

/** Looks at the tools, and works out what would remove each part. Changes nothing. */
function plan(chosen: Installer[], context: InstallContext): Step[] {
  const { cli } = context;
  const items = takeInventory(chosen, context);
  return chosen.flatMap((installer, at) =>
    installer.partsOf(context).flatMap((part, index): Step[] => {
      const state = items[at]?.parts[index];
      if (!state) {
        return [];
      }
      const { id } = installer;
      const command = removalOf(part, state, cli);
      const [status, detail]: [PartResult["status"], string] = !state.isInstalled
        ? ["missing", "not installed"]
        : command
          ? ["planned", command.join(" ")]
          : ["manual", byHand(part, state, cli)];
      return [{ id, part, command, result: { name: part.name, status, detail } }];
    }),
  );
}

/** Removes one part. A failure is reported, so the others still run. */
function remove({ part, command, result }: Step, cli: CliContext): PartResult {
  if (!command) {
    return result;
  }
  const { name } = part;
  const detail = command.join(" ");
  const [program, ...args] = command;
  try {
    if (program === "npm") {
      if (!mayInstallGlobally(cli)) {
        return {
          name,
          status: "manual",
          detail: `npm needs admin rights here. Run: sudo ${detail}`,
        };
      }
      npmRun(cli, cli.cwd, args);
      return { name, status: "removed", detail };
    }
    // A terminal that is open since before the installation does not have uv on PATH.
    const code = cli.run(
      [program === "uv" ? (locate(cli, "uv") ?? "uv") : program, ...args],
      cli.cwd,
    );
    if (code !== 0) {
      const end = code === null ? "did not start" : `failed with exit code ${String(code)}`;
      return { name, status: "failed", detail: `${detail} ${end}. Nothing else was tried.` };
    }
    return { name, status: "removed", detail };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { name, status: "failed", detail: reason };
  }
}

/** Other tools of `vk` that use the same package. */
function alsoIn({ id, part }: Step, context: InstallContext): string[] {
  const packages = Object.entries(part.packages ?? {});
  return INSTALLERS.filter(
    (other) =>
      other.id !== id &&
      other
        .partsOf(context)
        .some((one) =>
          packages.some(
            ([manager, name]) => one.packages?.[manager as keyof typeof one.packages] === name,
          ),
        ),
  ).map((other) => other.id);
}

/** `vk machine uninstall`: removes tools and apps, each with the package manager that has it. */
export async function machineUninstall(
  ids: string[],
  cli: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<CommandResult> {
  const chosen = [...new Set(ids)].map(getInstaller);
  const needed = chosen.filter(({ id }) => PROTECTED.has(id)).map(({ title }) => title);
  if (needed.length > 0) {
    throw new CliError(
      `vk does not remove ${needed.join(", ")}, because vk and brk do not work without it. Nothing was changed.`,
    );
  }
  const context: InstallContext = {
    ...{ cli, options, confirm, runtimes: {}, arch: process.arch, freeBytes },
    modelTier: 0,
  };
  const steps = plan(chosen, context);
  const planned = steps.filter(({ command }) => command !== null);
  const answer = (results: PartResult[], isChanged: boolean): CommandResult => {
    const tools = chosen.map(({ id }) => {
      const parts = results.filter((_, at) => steps[at]?.id === id);
      const shared = steps
        .filter((step) => step.id === id && step.command)
        .flatMap((step) => alsoIn(step, context));
      const notes = shared.length > 0 ? [`Also used by: ${[...new Set(shared)].join(", ")}`] : [];
      return { id, status: statusOf(parts), parts, notes };
    });
    return {
      data: { results: tools, dryRun: options.dryRun },
      text: [
        ...tools.flatMap(({ id, parts, notes }) => [
          ...parts.map(
            ({ name, status, detail }) =>
              `${MARKS[status]} ${name === id ? id : `${id} (${name})`}: ${status}, ${detail}`,
          ),
          ...notes.map((note) => `     ${note}`),
        ]),
        ...(planned.length > 0 && (isChanged || options.dryRun) ? [LEFT_BEHIND] : []),
      ],
      exitCode: results.some(({ status }) => status === "failed")
        ? ExitCode.error
        : ExitCode.success,
    };
  };
  const before = steps.map(({ result }) => result);
  if (options.dryRun || planned.length === 0) {
    return answer(before, false);
  }
  if (!options.yes) {
    if (!cli.interactive || options.json) {
      throw new CliError(
        "Pass --yes to uninstall without a prompt, or --dry-run to see the exact commands.",
      );
    }
    for (const line of [
      "These commands would run:",
      ...planned.map(({ result }) => `  ${result.detail}`),
      LEFT_BEHIND,
    ]) {
      cli.progress?.(line);
    }
    if (!(await confirm(`Remove ${planned.map(({ part }) => part.name).join(", ")}?`))) {
      return { data: { results: [] }, text: ["Nothing was changed."] };
    }
  }
  const results = steps.map((step) => remove(step, cli));
  // Some uninstallers open a window and go on alone, so only a second look tells.
  const after = plan(chosen, context);
  return answer(
    results.map((result, at) =>
      result.status === "removed" && after[at]?.result.status !== "missing"
        ? {
            ...result,
            status: "manual",
            detail: `${result.detail} ended well, but a copy is still there. Its own uninstaller may still be open, or it was installed twice. Look with: vk machine list ${steps[at]?.id ?? ""}`,
          }
        : result,
    ),
    true,
  );
}
