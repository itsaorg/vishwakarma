// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { InstallContext, Installer, InstallerResult, PartResult } from "../types/index.js";

/** The status that matters most, first. */
const ORDER: PartResult["status"][] = [
  "failed",
  "manual",
  "planned",
  "installed",
  "updated",
  "removed",
  "missing",
  "present",
];

/** What became of a tool, from what became of its parts. */
export const statusOf = (parts: readonly PartResult[]): PartResult["status"] =>
  ORDER.find((item) => parts.some((part) => part.status === item)) ?? "present";

/** Runs each installer in turn. One that fails does not stop the others. */
export async function runInstallers(
  installers: readonly Installer[],
  action: "install" | "update",
  context: InstallContext,
): Promise<InstallerResult[]> {
  const results: InstallerResult[] = [];
  const shown = new Set<string>();
  for (const installer of installers) {
    const { id, minTier = 0 } = installer;
    if (context.modelTier < minTier) {
      const note = `${installer.title} needs ${String(minTier)} GB of video memory, so it was skipped.`;
      results.push({ id, status: "skipped", parts: [], notes: [note] });
      continue;
    }
    const parts = await installer[action](context);
    const status = statusOf(parts);
    const changed = parts.some((part) => ["installed", "planned", "manual"].includes(part.status));
    const notes =
      action === "install" && changed
        ? (installer.notes?.(context) ?? []).filter((note) => !shown.has(note))
        : [];
    notes.forEach((note) => shown.add(note));
    results.push({ id, status, parts, notes });
  }
  return results;
}
