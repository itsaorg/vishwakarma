// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { binFolder, oldBinFolder } from "../path/ensure.js";
import { availableManagers } from "../provisioner/plan.js";
import type { CliContext, PackageManagerId, ToolPart } from "../types/index.js";
import { findCommand, pathFolders } from "../util/find-command.js";

/** Folders that installers use, which a terminal opened earlier does not have on PATH yet. */
function lateFolders({ env, home, platform }: CliContext): string[] {
  return [
    path.join(home, ".local", "bin"),
    path.join(home, ".cargo", "bin"),
    path.join(home, ".grok", "bin"),
    binFolder(home),
    oldBinFolder(home),
    ...(platform === "win32" && env.LOCALAPPDATA
      ? [
          path.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"),
          path.join(env.LOCALAPPDATA, "agy", "bin"),
        ]
      : []),
  ];
}

/** Finds a command on PATH, or in a folder that will be on PATH in the next terminal. */
export function locate(context: CliContext, command: string): string | null {
  const separator = context.platform === "win32" ? ";" : ":";
  // npm puts this folder first while a script runs. Its programs belong to one repo.
  const folders = [...pathFolders(context.env, context.platform), ...lateFolders(context)].filter(
    (folder) => !/[\\/]node_modules[\\/]\.bin[\\/]?$/.test(folder),
  );
  return findCommand({ PATH: folders.join(separator) }, context.platform, command);
}

/** Fills in `~` and `%NAME%`. Returns null when a variable is not set. */
export function expandPath(text: string, { env, home }: CliContext): string | null {
  const names = [...text.matchAll(/%([^%]+)%/g)].map((match) => match[1] ?? "");
  if (names.some((name) => !env[name])) {
    return null;
  }
  const full = names.reduce(
    (result, name) => result.replace(`%${name}%`, () => env[name] ?? ""),
    text,
  );
  return path.normalize(full.replace(/^~(?=\/)/, () => home));
}

/** The first package manager that installed this program itself. */
export function owner(part: ToolPart, context: CliContext): PackageManagerId | null {
  for (const manager of availableManagers(context)) {
    const name = part.packages?.[manager.id];
    if (name === undefined || !manager.accepts(name)) {
      continue;
    }
    const [file, ...args] = manager.query(name);
    const result = context.exec(file, args, context.cwd);
    const output = result.stdout.trim();
    // dpkg still lists a removed package while its settings are there.
    if (result.code === 0 && output && output !== "config-files") {
      return manager.id;
    }
  }
  return null;
}

/** The command of a program, when it is the right one. */
function findOwnCommand(part: ToolPart, context: CliContext): string | null {
  for (const command of part.commands ?? []) {
    const file = locate(context, command);
    if (file && (part.genuine?.(file) ?? true)) {
      return file;
    }
  }
  return null;
}

/** What a program answers that is not found by its name alone. */
export function findProbe(part: ToolPart, context: CliContext): string | null {
  for (const [command, ...args] of part.probes ?? []) {
    const file = /[~%]/.test(command) ? expandPath(command, context) : locate(context, command);
    const result = file ? context.exec(file, args, context.cwd) : null;
    if (result?.code === 0 && result.stdout.trim()) {
      return result.stdout.trim().split(/\r?\n/)[0] ?? null;
    }
  }
  return null;
}

/** A file or folder that only an installed program has. */
function findPath(part: ToolPart, context: CliContext): string | null {
  for (const item of part.paths ?? []) {
    const file = expandPath(item, context);
    if (file && existsSync(file)) {
      return file;
    }
  }
  return null;
}

/** The command of a program, or else a file that proves it. Starts nothing. */
export const findFile = (part: ToolPart, context: CliContext): string | null =>
  findOwnCommand(part, context) ?? findPath(part, context);

/** Says how a program was found, or returns null when it is not installed. */
export function findPart(part: ToolPart, context: CliContext): string | null {
  const found =
    findOwnCommand(part, context) ?? findProbe(part, context) ?? findPath(part, context);
  if (found) {
    return found;
  }
  const manager = owner(part, context);
  return manager && `installed with ${manager}`;
}
