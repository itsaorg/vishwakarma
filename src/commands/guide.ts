// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NOTHING, perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { addHook, canHook, isHooked, removeHook } from "../guide/claude.js";
import { guideFiles, posixScript, powershellScript } from "../guide/files.js";
import { addToProfile, isInProfile, isReadable, removeFromProfile } from "../guide/profile.js";
import { npm } from "../npm/client.js";
import type { CliContext, CommandResult, GlobalOptions, GuideTarget } from "../types/index.js";
import { findCommand } from "../util/find-command.js";
import { powershell } from "../util/powershell.js";
import { ownRoot, PACKAGE_NAME } from "../util/own-package.js";

/** Asks a PowerShell where its profile is, and whether it may load one. */
function powershellTarget(name: string, title: string, context: CliContext): GuideTarget | null {
  const program = findCommand(context.env, context.platform, name);
  if (!program) {
    return null;
  }
  const script = "$PROFILE.CurrentUserAllHosts; [string](Get-ExecutionPolicy)";
  const [file = "", policy = ""] = powershell(context.exec, script, context.home, program).split(
    /\r?\n/,
  );
  if (!path.isAbsolute(file)) {
    return null;
  }
  const isRefused = ["Restricted", "AllSigned"].includes(policy);
  return {
    title,
    file,
    problem: isRefused
      ? `${title} may not load a profile here (${policy}). Allow it with: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
      : null,
  };
}

/** The files that load the guide, for each shell and for Claude Code. */
function findTargets(context: CliContext): GuideTarget[] {
  const { home, env, platform } = context;
  const has = (name: string) => findCommand(env, platform, name) !== null;
  const bash = path.join(home, ".bashrc");
  const zsh = path.join(env.ZDOTDIR ?? home, ".zshrc");
  const claudeFolder = env.CLAUDE_CONFIG_DIR ?? path.join(home, ".claude");
  const claude = path.join(claudeFolder, "settings.json");
  const targets: (GuideTarget | null)[] = [
    has("bash") || existsSync(bash) ? { title: "Bash", file: bash, problem: null } : null,
    has("zsh") || existsSync(zsh) ? { title: "Zsh", file: zsh, problem: null } : null,
    powershellTarget("powershell", "Windows PowerShell", context),
    powershellTarget("pwsh", "PowerShell", context),
    has("claude") || existsSync(claudeFolder)
      ? {
          title: "Claude Code",
          file: claude,
          problem: canHook(claude) ? null : `${claude} could not be read, so it was left alone.`,
        }
      : null,
  ];
  return targets
    .filter((target) => target !== null)
    .map((target) =>
      target.problem === null && !isReadable(target.file)
        ? { ...target, problem: `${target.file} is saved as UTF-16, so it was left alone.` }
        : target,
    );
}

const isClaude = ({ title }: GuideTarget): boolean => title === "Claude Code";
const isOn = (target: GuideTarget): boolean =>
  isClaude(target) ? isHooked(target.file) : isInProfile(target.file);

/** The start file of the vk of this machine. The copy of a repo can go away at any time. */
function ownMain(context: CliContext): string {
  const { stdout } = npm(context, context.home, ["root", "--global"]);
  const folder = path.join(stdout.trim(), ...PACKAGE_NAME.split("/"));
  if (!stdout.trim() || !existsSync(folder) || realpathSync(folder) !== realpathSync(ownRoot)) {
    throw new CliError(
      `The guide needs the vk of this machine, not the one of a repo. Run: npm install --global ${PACKAGE_NAME}, then: vk guide on`,
    );
  }
  return path.join(folder, "dist", "cli", "main.js");
}

const describe = (targets: GuideTarget[]) =>
  targets.map((target) => ({ title: target.title, file: target.file, on: isOn(target) }));

/** `vk guide on` */
export async function guideOn(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const main = ownMain(context);
  const targets = findTargets(context);
  const usable = targets.filter(({ problem }) => problem === null);
  const warnings = targets.flatMap(({ problem }) => problem ?? []);
  if (usable.length === 0) {
    return { ...NOTHING, warnings: [...warnings, "There is no shell that the guide knows."] };
  }
  const plan = usable.map(({ title, file }) => `guide ${title} in ${file}`);
  const result = await perform(plan, {}, context, options, confirm, () => {
    const [posix, powershell] = guideFiles(context.home);
    mkdirSync(path.dirname(posix), { recursive: true });
    writeFileSync(posix, posixScript(main));
    // Windows PowerShell reads a file without this mark in an old code page.
    writeFileSync(powershell, `\uFEFF${powershellScript(main)}`);
    for (const target of usable) {
      if (isClaude(target)) {
        addHook(target.file, main);
      } else {
        addToProfile(target.file);
      }
    }
    return {
      data: { targets: describe(targets) },
      text: [
        ...usable.map(({ title, file }) => `${title}: on, in ${file}`),
        "Open a new terminal to use it. Switch it off with: vk guide off",
      ],
    };
  });
  return { ...result, warnings };
}

/** `vk guide off` */
export async function guideOff(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const targets = findTargets(context);
  const used = targets.filter(isOn);
  const scripts = guideFiles(context.home).filter((file) => existsSync(file));
  if (used.length + scripts.length === 0) {
    return { data: { targets: describe(targets) }, text: ["The guide is off."] };
  }
  const plan = [
    ...used.map(({ title, file }) => `take the guide out of ${file} (${title})`),
    ...scripts.map((file) => `delete ${file}`),
  ];
  return perform(plan, {}, context, options, confirm, () => {
    for (const target of used) {
      if (isClaude(target)) {
        removeHook(target.file);
      } else {
        removeFromProfile(target.file);
      }
    }
    for (const file of scripts) {
      rmSync(file);
    }
    return { data: { targets: describe(targets) }, text: ["The guide is off."] };
  });
}

/** `vk guide status` */
export function guideStatus(context: CliContext): CommandResult {
  const targets = findTargets(context);
  return {
    data: { targets: describe(targets) },
    text: targets.map((target) => `${isOn(target) ? "✅ on " : "➖ off"}  ${target.title}`),
    warnings: targets.flatMap(({ problem }) => problem ?? []),
  };
}
