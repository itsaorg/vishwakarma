// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, GlobalOptions, VendorId, VendorScriptResult } from "../types/index.js";
import { fetchHttps } from "./fetch-https.js";

const MAX_BYTES = 1024 * 1024;

/** Each vendor's install scripts, and the only hosts they may come from. */
export const VENDORS: Record<
  VendorId,
  { hosts: string[]; sh: string; ps1: string | null; args?: string[] }
> = {
  claude: {
    hosts: ["claude.ai", "downloads.claude.ai"],
    sh: "https://claude.ai/install.sh",
    ps1: "https://claude.ai/install.ps1",
  },
  grok: {
    hosts: ["x.ai"],
    sh: "https://x.ai/cli/install.sh",
    ps1: "https://x.ai/cli/install.ps1",
  },
  uv: {
    hosts: ["astral.sh", "releases.astral.sh"],
    sh: "https://astral.sh/uv/install.sh",
    ps1: "https://astral.sh/uv/install.ps1",
  },
  // On Windows rustup ships a program instead of a script, so winget installs it there.
  rustup: { hosts: ["sh.rustup.rs"], sh: "https://sh.rustup.rs", ps1: null, args: ["-y"] },
};

/**
 * Downloads a vendor's install script, shows it, and runs exactly the text that was shown.
 * It asks first, unless `--yes` is set.
 */
export async function runVendorScript(
  vendor: VendorId,
  context: CliContext,
  options: GlobalOptions,
  confirm: (message: string) => Promise<boolean>,
): Promise<VendorScriptResult> {
  const windows = context.platform === "win32";
  const { hosts, sh, ps1, args = [] } = VENDORS[vendor];
  const url = windows ? ps1 : sh;
  if (url === null) {
    throw new CliError(`${vendor} has no install script for this system.`);
  }
  const response = await fetchHttps(url, context.fetch, hosts);
  const script = await response.text();
  if (!script.trim() || script.length > MAX_BYTES) {
    throw new CliError(`${url} did not send a usable install script.`);
  }
  context.stderr(`--- ${url}\n${script.trimEnd()}\n--- end of ${url}\n`);
  if (options.dryRun) {
    return { url, ran: false };
  }
  if (!options.yes) {
    if (!context.interactive || options.json) {
      throw new CliError(`Pass --yes to run ${url} without a prompt, or --dry-run to read it.`);
    }
    if (!(await confirm(`Run this script from ${new URL(url).hostname}?`))) {
      return { url, ran: false };
    }
  }

  const folder = mkdtempSync(path.join(tmpdir(), "vk-script-"));
  try {
    const file = path.join(folder, windows ? "install.ps1" : "install.sh");
    // Windows PowerShell reads a file without a byte order mark in the local code page.
    writeFileSync(file, windows ? `\uFEFF${script}` : script, { mode: 0o600 });
    const command: [string, ...string[]] = windows
      ? ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...args]
      : [script.startsWith("#!/bin/sh") ? "sh" : "bash", file, ...args];
    const code = context.run(command, context.cwd);
    if (code !== 0) {
      throw new CliError(`The ${vendor} install script failed with exit code ${String(code)}.`);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return { url, ran: true };
}
