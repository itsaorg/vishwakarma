// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { OLD_FOLDER, VK_FOLDER } from "../config/files.js";
import type { CliContext, PathChange } from "../types/index.js";
import { addToProfile, profileFile } from "./shell-profile.js";
import { addToUserPath } from "./windows-user-path.js";

/** The folder verified downloads go to. */
export function binFolder(home: string): string {
  return path.join(home, VK_FOLDER, "bin");
}

/** The folder vk 0.2 put verified downloads in. */
export function oldBinFolder(home: string): string {
  return path.join(home, OLD_FOLDER, "bin");
}

/** Puts a folder on the user's PATH for every shell this package supports. Safe to repeat. */
export function ensureOnPath(folder: string, context: CliContext, dryRun: boolean): PathChange[] {
  const { platform, home, exec, env, cwd } = context;
  const changes: PathChange[] = [];
  if (platform === "win32") {
    changes.push({
      target: "User PATH",
      changed: addToUserPath(folder, exec, env, cwd, dryRun),
    });
  }
  changes.push({
    target: profileFile(home, platform),
    changed: addToProfile(folder, home, platform, dryRun),
  });
  return changes;
}
