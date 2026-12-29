// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AliasResult, CliContext } from "../types/index.js";
import { findCommand } from "../util/find-command.js";

const MARKER = "vishwakarma devenv alias";

/** The files that make up the alias on a platform. */
function shims(platform: NodeJS.Platform): Record<string, string> {
  const sh = `#!/bin/sh\n# ${MARKER}\nexec "$(dirname "$0")/vk" "$@"\n`;
  if (platform !== "win32") {
    return { devenv: sh };
  }
  return {
    devenv: sh,
    "devenv.cmd": `@rem ${MARKER}\r\n@"%~dp0vk.cmd" %*\r\n`,
    "devenv.ps1": `# ${MARKER}\n& "$PSScriptRoot/vk.ps1" @args\nexit $LASTEXITCODE\n`,
  };
}

/** Tells whether a file is an alias this package wrote. */
function isOurs(file: string): boolean {
  return readFileSync(file, "utf8").slice(0, 200).includes(MARKER);
}

/** Adds `devenv` next to the global `vk`, unless another `devenv` is already on PATH. */
export function installAlias(context: CliContext, dryRun: boolean): AliasResult {
  const other = findCommand(context.env, context.platform, "devenv");
  if (other) {
    return isOurs(other)
      ? {
          status: "unchanged",
          directory: path.dirname(other),
          files: [],
          reason: "The devenv alias is already installed.",
        }
      : {
          status: "skipped",
          directory: null,
          files: [],
          reason: `Another devenv is already on PATH at ${other}. Use vk instead.`,
        };
  }
  const vk = findCommand(context.env, context.platform, "vk");
  if (!vk) {
    return {
      status: "skipped",
      directory: null,
      files: [],
      reason: "There is no global vk on PATH to point the alias at.",
    };
  }
  const directory = path.dirname(vk);
  const files = Object.entries(shims(context.platform)).map(([name, content]) => {
    const file = path.join(directory, name);
    if (!dryRun) {
      writeFileSync(file, content, { mode: 0o755 });
    }
    return file;
  });
  return { status: "installed", directory, files, reason: "devenv now runs vk." };
}

/** Removes the alias, and leaves any other `devenv` alone. */
export function removeAlias(context: CliContext, dryRun: boolean): AliasResult {
  const found = findCommand(context.env, context.platform, "devenv");
  if (!found || !isOurs(found)) {
    return {
      status: "unchanged",
      directory: null,
      files: [],
      reason: "The devenv alias is not installed.",
    };
  }
  const directory = path.dirname(found);
  const files = Object.keys(shims(context.platform))
    .map((name) => path.join(directory, name))
    .filter((file) => existsSync(file) && isOurs(file));
  if (!dryRun) {
    files.forEach((file) => {
      rmSync(file);
    });
  }
  return { status: "removed", directory, files, reason: "The devenv alias is removed." };
}
