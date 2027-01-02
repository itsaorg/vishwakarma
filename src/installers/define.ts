// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { InstallContext, Installer, InstallerSpec, PartResult } from "../types/index.js";
import { applyPart } from "./apply-part.js";
import { findPart } from "./find-part.js";

/** Gives a tool its four actions, from the facts in its own file. */
export function defineInstaller({ parts, ...facts }: InstallerSpec): Installer {
  const detect = (context: InstallContext): PartResult[] =>
    parts(context).map((part) => {
      const found = findPart(part, context.cli);
      return {
        name: part.name,
        status: found ? "present" : "missing",
        detail: found ?? "not installed",
      };
    });
  const apply = async (
    action: "install" | "update",
    context: InstallContext,
  ): Promise<PartResult[]> => {
    const results: PartResult[] = [];
    for (const part of parts(context)) {
      results.push(await applyPart(part, action, context));
    }
    return results;
  };
  return {
    ...facts,
    partsOf: parts,
    detect,
    install: (context) => apply("install", context),
    update: (context) => apply("update", context),
    verify: detect,
  };
}
