// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { planPackage } from "../provisioner/plan.js";
import type { CliContext, PartState, ToolPart } from "../types/index.js";

/** Without these, `vk` or `brk` stops working. A person can still remove them by hand. */
export const PROTECTED: ReadonlySet<string> = new Set(["node", "git", "vishwakarma", "barbarik"]);

/** The name that uv lists a tool by, or null when uv did not install it as a tool. */
export const uvToolOf = ({ uv }: ToolPart): string | null =>
  uv?.install[0] === "tool" ? (uv.install.at(-1) ?? "").toLowerCase().replaceAll("_", "-") : null;

/**
 * The command that removes a program, or null when no package manager reports it. `vk` then does
 * not guess, because deleting files on its own could hit something else.
 */
export function removalOf(
  part: ToolPart,
  { isInstalled, source }: PartState,
  cli: CliContext,
): [string, ...string[]] | null {
  if (!isInstalled || source === null) {
    return null;
  }
  if (source === "npm") {
    return part.npm === undefined ? null : ["npm", "uninstall", "--global", part.npm];
  }
  if (source === "uv") {
    return ["uv", "tool", "uninstall", uvToolOf(part) ?? ""];
  }
  const name = part.packages?.[source as keyof typeof part.packages];
  return name === undefined
    ? null
    : (planPackage({ [source]: name }, "remove", cli)?.command ?? null);
}
