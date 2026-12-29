// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";

const MARKER = "# added by vishwakarma";

/** Writes a folder the way a POSIX shell reads it, with $HOME when it is in the home folder. */
export function shellFolder(folder: string, home: string, platform: NodeJS.Platform): string {
  const flavor = platform === "win32" ? path.win32 : path.posix;
  const relative = flavor.relative(home, folder);
  const inHome = relative !== "" && !relative.startsWith("..") && !flavor.isAbsolute(relative);
  const posix = (text: string): string =>
    platform === "win32"
      ? text
          .replaceAll("\\", "/")
          .replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`)
      : text;
  const escaped = posix(inHome ? relative : folder).replace(/["$`\\]/g, "\\$&");
  return inHome ? `$HOME/${escaped}` : escaped;
}

/** The profile an interactive shell reads: zsh on macOS, bash (Git Bash and UCRT64 too) elsewhere. */
export function profileFile(home: string, platform: NodeJS.Platform): string {
  return path.join(home, platform === "darwin" ? ".zshrc" : ".bashrc");
}

/** Adds one PATH line to the shell profile. Returns false when it was there already. */
export function addToProfile(
  folder: string,
  home: string,
  platform: NodeJS.Platform,
  dryRun: boolean,
): boolean {
  const file = profileFile(home, platform);
  const line = `export PATH="${shellFolder(folder, home, platform)}:$PATH" ${MARKER}`;
  const current = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (current.split(/\r?\n/).includes(line)) {
    return false;
  }
  if (!dryRun) {
    appendFileSync(file, `${current === "" || current.endsWith("\n") ? "" : "\n"}${line}\n`);
  }
  return true;
}
