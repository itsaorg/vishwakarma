// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const MARK = "# added by vishwakarma guide";
const POSIX = `if [ -f "$HOME/.vishwakarma/guide.sh" ]; then . "$HOME/.vishwakarma/guide.sh"; fi ${MARK}`;
const POWERSHELL = `if (Test-Path "$HOME/.vishwakarma/guide.ps1") { . "$HOME/.vishwakarma/guide.ps1" } ${MARK}`;

/** One byte for one character, so whatever encoding a profile has, its text stays the same. */
const BYTES = "latin1";

const read = (file: string): string => (existsSync(file) ? readFileSync(file, BYTES) : "");
const lineFor = (file: string): string => (file.endsWith(".ps1") ? POWERSHELL : POSIX);

export const isInProfile = (file: string): boolean => read(file).includes(MARK);

/** Whether a line can be added. PowerShell can also save a profile as UTF-16. */
export const isReadable = (file: string): boolean => !read(file).slice(0, 200).includes("\0");

/** Loads the guide in a shell profile. The line break before it always belongs to the line. */
export function addToProfile(file: string): void {
  const text = read(file);
  if (text.includes(MARK)) {
    return;
  }
  const end = text.includes("\r\n") ? "\r\n" : "\n";
  mkdirSync(path.dirname(file), { recursive: true });
  const line = `${lineFor(file)}${end}`;
  writeFileSync(file, existsSync(file) ? `${text}${end}${line}` : line, BYTES);
}

/** Takes the line out again. The rest stays byte for byte. */
export function removeFromProfile(file: string): void {
  const text = read(file);
  const line = lineFor(file);
  const at = text.indexOf(line);
  if (at < 0) {
    return;
  }
  const breakAt = (from: number) => /^\r?\n/.exec(text.slice(from))?.[0].length ?? 0;
  const before = text.slice(0, at).replace(/\r?\n$/, "");
  const after = text.slice(at + line.length + breakAt(at + line.length));
  if (at === 0 && after === "") {
    rmSync(file);
    return;
  }
  const isJoined = before !== "" && after !== "" && !before.endsWith("\n");
  writeFileSync(file, `${before}${isJoined ? "\n" : ""}${after}`, BYTES);
}
