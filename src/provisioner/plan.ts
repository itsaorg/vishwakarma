// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { CliContext, PackageManager, PackageNames, PackagePlan } from "../types/index.js";
import { findCommand } from "../util/find-command.js";
import { managerCommand, MANAGERS } from "./managers.js";

/** Package names go to a process as arguments, so they may not look like an option or a shell word. */
const SAFE_NAME = /^[A-Za-z0-9@][\w.@+/-]*$/;

/** Lists the package managers this machine has, in the order they are tried. */
export function availableManagers(context: Pick<CliContext, "env" | "platform">): PackageManager[] {
  return MANAGERS.filter(
    (manager) =>
      manager.platform === context.platform &&
      findCommand(context.env, context.platform, managerCommand(manager.id)) !== null,
  );
}

/**
 * Picks the first available manager that has the package, and builds its command.
 * Returns null when none does, which means the verified download is next.
 */
export function planPackage(
  names: PackageNames,
  action: "install" | "update" | "remove",
  context: Pick<CliContext, "env" | "platform" | "isRoot">,
): PackagePlan | null {
  for (const manager of availableManagers(context)) {
    const name = names[manager.id];
    if (name === undefined || !manager.accepts(name)) {
      continue;
    }
    if (!SAFE_NAME.test(name)) {
      throw new CliError(`"${name}" is not a valid package name for ${manager.id}.`);
    }
    const command = manager[action](name);
    return {
      manager: manager.id,
      name,
      command: manager.needsRoot && !context.isRoot ? ["sudo", ...command] : command,
    };
  }
  return null;
}
