// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import type { LocalInstall } from "../types/index.js";
import { PACKAGE_NAME } from "../util/own-package.js";
import { isRecord, readJson } from "../util/read-json.js";

/** Reads an installed copy of this package from a `node_modules` folder. */
function readInstall(dir: string): LocalInstall | null {
  const candidate = path.join(dir, "node_modules", ...PACKAGE_NAME.split("/"));
  if (!existsSync(path.join(candidate, "package.json"))) {
    return null;
  }
  const root = realpathSync(candidate);
  const pkg = readJson(path.join(root, "package.json"));
  const bin = isRecord(pkg) && isRecord(pkg.bin) ? pkg.bin.vk : undefined;
  if (!isRecord(pkg) || typeof bin !== "string") {
    return null;
  }
  const main = path.resolve(root, bin);
  const inside = main.startsWith(root + path.sep);
  return inside && existsSync(main) ? { root, main, version: String(pkg.version) } : null;
}

/**
 * Finds the copy a repo pins, from the current folder up to the folder that holds `.git`.
 * Outside a Git repo only the current folder counts, so a copy in a home folder is never used.
 */
export function findLocalInstall(cwd: string, ownRoot: string): LocalInstall | null {
  const start = path.resolve(cwd);
  const chain = [start];
  while (!existsSync(path.join(chain.at(-1) ?? start, ".git"))) {
    const dir = chain.at(-1) ?? start;
    const parent = path.dirname(dir);
    if (parent === dir) {
      chain.length = 1;
      break;
    }
    chain.push(parent);
  }
  for (const dir of chain) {
    const install = readInstall(dir);
    if (install) {
      return install.root === realpathSync(ownRoot) ? null : install;
    }
  }
  return null;
}
