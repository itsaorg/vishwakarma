// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, realpathSync, statSync } from "node:fs";

/** npm's own launchers are a few hundred bytes. A real program is far larger. */
const MAX_LAUNCHER_BYTES = 64 * 1024;

/** The real place of a command, with the text of the launcher that npm wrote for it. */
export function readLauncher(file: string): string {
  const real = realpathSync(file);
  return statSync(real).size <= MAX_LAUNCHER_BYTES
    ? `${real}\n${readFileSync(real, "utf8")}`
    : real;
}

/** Whether a command comes from a global npm package, and not from another one of that name. */
export function isFromPackage(file: string, name: string): boolean {
  try {
    const place = readLauncher(file).replaceAll("\\", "/");
    return new RegExp(`node_modules/+${name}/`).test(place);
  } catch {
    return false;
  }
}
