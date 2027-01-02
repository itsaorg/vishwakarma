// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isRecord, readJson } from "../util/read-json.js";

const RANGES = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

/**
 * Brings the versions and dependency ranges of the own packages from package.json into the
 * lockfile, and leaves every other line alone. npm itself may rewrite much more, depending on its
 * version. False when the lockfile has no list of packages.
 */
export function syncLockfile(root: string): boolean {
  const file = path.join(root, "package-lock.json");
  const text = readFileSync(file, "utf8");
  const lock: unknown = JSON.parse(text);
  if (!isRecord(lock) || !isRecord(lock.packages) || !isRecord(lock.packages[""])) {
    return false;
  }
  for (const [folder, entry] of Object.entries(lock.packages)) {
    const manifestFile = path.join(root, folder, "package.json");
    if (/(?:^|\/)node_modules\//.test(folder) || !isRecord(entry) || !existsSync(manifestFile)) {
      continue;
    }
    const manifest = readJson(manifestFile);
    if (!isRecord(manifest)) {
      continue;
    }
    for (const key of ["version", ...RANGES]) {
      if (key in entry && key in manifest) {
        entry[key] = manifest[key];
      }
    }
  }
  const own = lock.packages[""];
  if (isRecord(own) && "version" in lock && "version" in own) {
    lock.version = own.version;
  }
  const indent = /^[ \t]+/m.exec(text)?.[0] ?? "";
  const end = /\s*$/.exec(text)?.[0] ?? "";
  writeFileSync(file, `${JSON.stringify(lock, null, indent)}${end}`);
  return true;
}
