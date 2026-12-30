// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";

/** Quotes one argument for the shell that runs the tasks: cmd on Windows, sh elsewhere. */
export function quoteArg(arg: string, platform: NodeJS.Platform): string {
  if (/^[\w@+=:,./-]+$/.test(arg)) {
    return arg;
  }
  if (platform !== "win32") {
    return `'${arg.replaceAll("'", `'\\''`)}'`;
  }
  // cmd expands these even inside quotes, so there is no safe way to pass them on.
  if (/["%!\r\n]/.test(arg)) {
    throw new CliError(`Windows cannot pass this argument to a task safely: ${arg}`);
  }
  return `"${arg.replace(/\\+$/, "$&$&")}"`;
}
