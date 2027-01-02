// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { MANAGERS } from "../provisioner/managers.js";
import type { CliContext, ToolPart } from "../types/index.js";
import { findPart } from "./find-part.js";

const INSTALLER_STOPPED = 0x8a150006;
const IN_USE = "An open program uses it. Close that program, then try again.";
const NO_ANSWER =
  "The download stopped, because the server did not answer. Check the internet connection, a VPN or a proxy, then try again.";
const CANCELLED = "It was cancelled, or Windows did not get a yes as administrator. Try again.";

/** Codes of Windows for a connection that did not work. winget passes them on. */
const NETWORK = new Set([
  0x80072ee2, // It took too long.
  0x80072ee7, // The name of the server was not found.
  0x80072efd, // No connection.
  0x80072efe, // The connection was cut.
  0x80072eff, // The connection was reset.
  0x8a150008, // winget could not download the installer.
  0x8a150107, // The installer found no network.
]);

/** What a person can do about the other codes. */
const REASONS = new Map([
  [0x800704c7, CANCELLED],
  [0x8a15010c, CANCELLED],
  [0x8a150101, IN_USE],
  [0x8a150103, IN_USE],
  [0x8a150111, IN_USE],
  [0x8a150102, "Another installation is running. Wait until it is done, then try again."],
  [0x8a150105, "The disk is full. Make space, then try again."],
  [0x8a150109, "Restart the computer to finish it."],
  [0x8a15010a, "Restart the computer, then try again."],
  [INSTALLER_STOPPED, "Its own installer stopped. The lines of winget above name its log."],
]);

/** Node.js gives exit codes without a sign, and other programs with one. */
const unsigned = (code: number): number => code >>> 0;

/** Whether the connection failed, so nothing was installed and a second try can work. */
export const isNetworkFailure = (code: number | null): boolean =>
  code !== null && NETWORK.has(unsigned(code));

/** The programs that run from a folder, or that loaded a part of it. Empty when nobody can tell. */
function programsIn(folder: string, { exec, cwd }: CliContext): string[] {
  const inside = `'${folder.replaceAll("'", "''")}\\', 'OrdinalIgnoreCase'`;
  // The parts of a program of somebody else are not readable, which is no reason to stop.
  const script = `Get-Process | Where-Object { try { @($_.Path) + @($_.Modules.FileName) | Where-Object { $_ -and $_.StartsWith(${inside}) } } catch {} } | Select-Object -ExpandProperty Name -Unique`;
  const { code, stdout } = exec(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    cwd,
  );
  return code === 0
    ? stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    : [];
}

/** Why the installer of a program stopped, when the program is one that must not be in use. */
function whoUses(part: ToolPart, context: CliContext, isCertain: boolean): string | null {
  const folder = part.closeFirst?.(findPart(part, context) ?? "");
  if (!folder) {
    return null;
  }
  const programs = programsIn(folder, context);
  return programs.length > 0
    ? `These programs use it: ${programs.join(", ")}. Close them, and the terminals, editors and coding agents that started them, then try again.`
    : isCertain
      ? null
      : "Its own installer stopped, most likely because an open program used it. Close terminals, editors and coding agents, then try again. The lines of winget above name its log.";
}

/** The newer version that winget still offers for a program, or null when there is none. */
export function offeredByWinget(part: ToolPart, { exec, cwd }: CliContext): string | null {
  const winget = MANAGERS.find(({ id }) => id === "winget");
  const name = part.packages?.winget;
  if (!winget || name === undefined) {
    return null;
  }
  const [file, ...args] = winget.query(name);
  const { stdout } = exec(file, args, cwd);
  const [found] = winget.inventory.flatMap(({ read }) => read(stdout, [name]));
  return found?.[1].latest ?? null;
}

/** Says in plain words why winget failed, or returns null for a code that nobody explained yet. */
export function explainWinget(part: ToolPart, code: number, context: CliContext): string | null {
  const key = unsigned(code);
  const reason =
    (key === INSTALLER_STOPPED || REASONS.get(key) === IN_USE
      ? whoUses(part, context, key !== INSTALLER_STOPPED)
      : null) ?? (isNetworkFailure(key) ? NO_ANSWER : REASONS.get(key));
  return reason ? `${reason} (winget exit code 0x${key.toString(16)})` : null;
}
