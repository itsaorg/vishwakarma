// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { fileURLToPath } from "node:url";
import { isRecord, readJson } from "./read-json.js";

/** The npm name of this package. */
export const PACKAGE_NAME = "@itsaorg/vishwakarma";

/** The folder this copy of the package runs from. */
export const ownRoot = fileURLToPath(new URL("../..", import.meta.url)).replace(/[\\/]$/, "");

/** The version of this copy of the package. */
export function ownVersion(): string {
  const pkg = readJson(path.join(ownRoot, "package.json"));
  return isRecord(pkg) && typeof pkg.version === "string" ? pkg.version : "0.0.0";
}
