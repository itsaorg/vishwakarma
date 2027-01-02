// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import { takeInventory } from "../installers/inventory.js";
import { getInstaller, INSTALLERS } from "../installers/registry.js";
import { freeBytes } from "../provisioner/disk.js";
import type { CliContext, CommandResult, GlobalOptions, InventoryItem } from "../types/index.js";

const KINDS = ["all", "tool", "app"];

const describe = ({ id, title, version, latest, hasUpdate, source }: InventoryItem): string =>
  source === null
    ? `➖ ${id}: ${title}`
    : `${hasUpdate ? "⬆️ " : "✅"} ${id}: ${title} ${version ?? "(no version)"}${hasUpdate ? ` -> ${latest ?? ""}` : ""}`;

/** `vk machine list`: what vk can install, what is there, and what has a newer version. */
export function machineList(
  {
    ids,
    kind,
    installed,
    updates,
  }: {
    ids: string[];
    kind: string;
    installed: boolean;
    updates: boolean;
  },
  cli: CliContext,
  options: GlobalOptions,
): CommandResult {
  if (!KINDS.includes(kind)) {
    throw new CliError(`"${kind}" is not a kind. Use ${KINDS.join(", ")}.`);
  }
  const chosen = (ids.length > 0 ? [...new Set(ids)].map(getInstaller) : INSTALLERS).filter(
    (item) => kind === "all" || (item.kind ?? "tool") === kind,
  );
  const items = takeInventory(chosen, {
    ...{ cli, options, runtimes: {}, modelTier: 0, arch: process.arch, freeBytes },
    confirm: () => Promise.resolve(false),
  }).filter((item) => (!installed || item.isInstalled) && (!updates || item.hasUpdate));
  const groups = [...new Set(items.map(({ category }) => category))];
  const behind = items.filter(({ hasUpdate }) => hasUpdate).map(({ id }) => id);
  return {
    data: { items, updates: behind },
    text: [
      ...groups.flatMap((group) => [
        `${group}:`,
        ...items.filter(({ category }) => category === group).map((item) => `  ${describe(item)}`),
      ]),
      ...(behind.length > 0
        ? [`Update with: vk machine update ${behind.join(" ")}`]
        : updates
          ? ["Everything that vk knows is up to date."]
          : []),
    ],
  };
}
