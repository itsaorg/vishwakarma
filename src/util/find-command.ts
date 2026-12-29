// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { lstatSync } from "node:fs";
import path from "node:path";

/** Lists the folders on PATH, whatever the case of the variable's name. */
export function pathFolders(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  const key = Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  return (env[key] ?? "").split(platform === "win32" ? ";" : ":").filter(Boolean);
}

/** Tells whether a file is there. `lstat` also sees Windows app aliases such as winget.exe. */
function isThere(file: string): boolean {
  try {
    return !lstatSync(file).isDirectory();
  } catch {
    return false;
  }
}

/** Finds a command on PATH and returns its full path. */
export function findCommand(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  name: string,
): string | null {
  const extensions = platform === "win32" ? ["", ".exe", ".cmd", ".bat", ".ps1"] : [""];
  for (const folder of pathFolders(env, platform)) {
    for (const extension of extensions) {
      const file = path.join(folder, name + extension);
      if (isThere(file)) {
        return file;
      }
    }
  }
  return null;
}
