// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { Exec } from "../types/index.js";

/**
 * Runs a PowerShell script and returns its UTF-8 output. The script travels encoded, so no
 * quoting rule or code page can change it.
 */
export function powershell(
  exec: Exec,
  script: string,
  cwd: string,
  program = "powershell.exe",
): string {
  const full = `$ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ${script}`;
  const encoded = Buffer.from(full, "utf16le").toString("base64");
  const result = exec(program, ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], cwd);
  if (result.code !== 0) {
    throw new CliError("PowerShell could not finish a step. Run again with --verbose.");
  }
  return result.stdout.trim();
}

/** Turns text into a PowerShell expression that yields exactly that text. */
export function powershellText(text: string): string {
  const encoded = Buffer.from(text, "utf8").toString("base64");
  return `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String("${encoded}"))`;
}
