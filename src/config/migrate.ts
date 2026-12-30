// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { MigrationPlan } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { configFile, OLD_KEY, oldConfigFile } from "./files.js";
import { parseConfig, sameConfig } from "./load.js";
import { OLD_SCHEMA_URL, SCHEMA_URL } from "./schema.js";

/** Works out how to move a repo from the names of vk 0.2. Null when it does not use them. */
export function planMigration(root: string): MigrationPlan | null {
  const target = configFile(root);
  const oldFile = oldConfigFile(root);
  const manifest = path.join(root, "package.json");
  const rawFile = readJson(oldFile);
  const pkg = readJson(manifest);
  const rawKey = isRecord(pkg) ? pkg[OLD_KEY] : undefined;
  if (rawFile === undefined && rawKey === undefined) {
    return null;
  }

  // The text of the file is kept as it is, so its layout does not change.
  const text =
    rawFile === undefined
      ? `${JSON.stringify(rawKey, null, 2)}\n`
      : readFileSync(oldFile, "utf8").replace(/^\uFEFF/, "");
  const from = rawFile === undefined ? `"${OLD_KEY}" in ${manifest}` : oldFile;
  const config = parseConfig(rawFile ?? rawKey, from);
  if (rawKey !== undefined && !sameConfig(config, rawKey)) {
    throw new CliError(
      `${oldFile} and the "${OLD_KEY}" key in ${manifest} disagree. Remove the one that is wrong, then try again.`,
    );
  }
  if (existsSync(target)) {
    if (!sameConfig(config, readJson(target))) {
      throw new CliError(`${target} already exists and differs from ${from}. Remove one of them.`);
    }
  }
  return {
    target,
    content: existsSync(target) ? null : text.replaceAll(OLD_SCHEMA_URL, SCHEMA_URL),
    oldFile: rawFile === undefined ? null : oldFile,
    manifest: rawKey === undefined ? null : manifest,
  };
}

/** Removes the old key from `package.json` and keeps its indent, line ends and last line. */
function dropKey(manifest: string): void {
  const text = readFileSync(manifest, "utf8");
  const pkg = readJson(manifest) as Record<string, unknown>;
  const rest = Object.fromEntries(Object.entries(pkg).filter(([key]) => key !== OLD_KEY));
  const indent = /^\uFEFF?\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? 2;
  const end = /\n$/.test(text) ? "\n" : "";
  const json = `${JSON.stringify(rest, null, indent)}${end}`;
  writeFileSync(manifest, text.includes("\r\n") ? json.replaceAll("\n", "\r\n") : json);
}

/** Moves the config. The new file is written first, so a failure never loses the config. */
export function applyMigration(plan: MigrationPlan): void {
  if (plan.content !== null) {
    mkdirSync(path.dirname(plan.target), { recursive: true });
    writeFileSync(plan.target, plan.content, { flag: "wx" });
  }
  if (plan.oldFile) {
    rmSync(plan.oldFile);
    const folder = path.dirname(plan.oldFile);
    if (readdirSync(folder).length === 0) {
      rmdirSync(folder);
    }
  }
  if (plan.manifest) {
    dropKey(plan.manifest);
  }
}
