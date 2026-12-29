// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isRecord, readJson } from "../util/read-json.js";
import { SCHEMA_URL } from "./schema.js";

const TASKS = ["setup", "check", "build", "test", "dev"] as const;

/** Builds a first config from what the repo already has. */
export function starterConfig(root: string): Record<string, unknown> & { name: string } {
  const pkg = readJson(path.join(root, "package.json"));
  const manifest = isRecord(pkg) ? pkg : {};
  const scripts = isRecord(manifest.scripts) ? manifest.scripts : {};
  const tasks = Object.fromEntries(
    TASKS.filter((task) => typeof scripts[task] === "string").map((task) => [
      task,
      [`npm run ${task}`],
    ]),
  );
  const nvmrc = path.join(root, ".nvmrc");
  const node = existsSync(nvmrc)
    ? /^v?(\d+(?:\.\d+){0,2})\s*$/.exec(readFileSync(nvmrc, "utf8"))?.[1]
    : undefined;
  return {
    $schema: SCHEMA_URL,
    name:
      typeof manifest.name === "string" && manifest.name
        ? manifest.name.replace(/^@[^/]+\//, "")
        : path.basename(root),
    ...(node ? { runtimes: { node } } : {}),
    ...(Object.keys(tasks).length > 0 ? { tasks } : {}),
  };
}
