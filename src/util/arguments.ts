// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";

/** Reads a whole number above zero, such as an issue number or `#12`. */
export function positive(text: string): number {
  const digits = /^#?([1-9]\d{0,14})$/.exec(text)?.[1];
  if (!digits) {
    throw new CliError(`"${text}" is not a number above zero.`);
  }
  return Number(digits);
}

/** Reads a text file that a person or agent wrote for GitHub. An empty one is a mistake. */
export function readText({ cwd }: { cwd: string }, file: string): string {
  let text: string;
  try {
    text = readFileSync(path.resolve(cwd, file), "utf8");
  } catch {
    throw new CliError(`Could not read ${file}.`);
  }
  if (!text.trim()) {
    throw new CliError(`${file} is empty.`);
  }
  return text;
}
