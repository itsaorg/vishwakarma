// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Exec } from "../types/index.js";
import { powershell, powershellText } from "../util/powershell.js";
import { addEntry } from "./entries.js";

// HKCU is the user's own registry. The system PATH lives in HKLM and is never opened here.
const KEY = "HKCU:\\Environment";

/** Reads the user PATH without expanding variables such as %USERPROFILE%. */
export function readUserPath(exec: Exec, cwd: string): string {
  return powershell(
    exec,
    `[Console]::Out.Write((Get-Item "${KEY}").GetValue("Path", "", "DoNotExpandEnvironmentNames"))`,
    cwd,
  );
}

/** Adds a folder to the user PATH. Returns false when it was there already. */
export function addToUserPath(
  folder: string,
  exec: Exec,
  env: NodeJS.ProcessEnv,
  cwd: string,
  dryRun: boolean,
): boolean {
  const current = readUserPath(exec, cwd);
  const next = addEntry(current, folder, "win32", env);
  if (next === current) {
    return false;
  }
  if (!dryRun) {
    // The value keeps its registry type. Clearing a variable that does not exist makes .NET
    // tell running programs that the environment changed.
    powershell(
      exec,
      `$key = Get-Item "${KEY}"; $kind = if ($key.GetValueNames() -contains "Path") { $key.GetValueKind("Path") } else { "ExpandString" }; ` +
        `Set-ItemProperty "${KEY}" -Name Path -Value (${powershellText(next)}) -Type $kind; ` +
        `[Environment]::SetEnvironmentVariable("VK_PATH_REFRESH", $null, "User")`,
      cwd,
    );
  }
  return true;
}
