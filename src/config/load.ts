// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { CliError } from "../cli/cli-error.js";
import type { ConfigSource, LoadedConfig, VkConfig } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { CONFIG_KEY, configFile, OLD_KEY, oldConfigFile } from "./files.js";
import { vkConfigSchema } from "./schema.js";

/** Validates a raw config and names the file, the field and the reason when it is wrong. */
export function parseConfig(raw: unknown, label: string): VkConfig {
  const result = vkConfigSchema.safeParse(raw);
  if (result.success) {
    return result.data;
  }
  const lines = result.error.issues.map((issue) => {
    const field = issue.path.map(String).join(".") || "(top level)";
    return `  ${field}: ${issue.message}`;
  });
  throw new CliError(`${label} is not valid:\n${lines.join("\n")}`);
}

/** Drops `$schema`, which only editors use. */
function withoutSchema(config: VkConfig): VkConfig {
  const copy = { ...config };
  delete copy.$schema;
  return copy;
}

/** Tells whether a raw config means the same as a valid one. */
export function sameConfig(config: VkConfig, raw: unknown): boolean {
  const other = vkConfigSchema.safeParse(raw);
  return other.success && isDeepStrictEqual(withoutSchema(config), withoutSchema(other.data));
}

/** Reads a config file, or else a key in `package.json`. The file wins when both are there. */
function readPair(
  file: string,
  source: ConfigSource,
  manifest: string,
  key: string,
): LoadedConfig | null {
  const rawFile = readJson(file);
  const pkg = readJson(manifest);
  const rawKey = isRecord(pkg) ? pkg[key] : undefined;
  if (rawFile === undefined) {
    return rawKey === undefined
      ? null
      : {
          config: parseConfig(rawKey, `"${key}" in ${manifest}`),
          source: "package.json",
          file: manifest,
          warnings: [],
        };
  }
  const config = parseConfig(rawFile, file);
  const agree = rawKey === undefined || sameConfig(config, rawKey);
  const warning = `${file} and the "${key}" key in ${manifest} disagree. Using ${path.basename(file)}; remove or update the key.`;
  return { config, source, file, warnings: agree ? [] : [warning] };
}

/**
 * Loads the config of a repo. `.vishwakarma/vk.json` wins over the `vishwakarma` key in
 * `package.json`, and a warning says so when the two disagree. The names of vk 0.2 are read
 * when neither is there, with a warning.
 */
export function loadConfig(root: string): LoadedConfig {
  const manifest = path.join(root, "package.json");
  const current = readPair(configFile(root), "vk.json", manifest, CONFIG_KEY);
  if (current) {
    return current;
  }
  const old = readPair(oldConfigFile(root), "devenv.json", manifest, OLD_KEY);
  if (!old) {
    return { config: null, source: null, file: null, warnings: [] };
  }
  const where = old.source === "package.json" ? `The "${OLD_KEY}" key in ${manifest}` : old.file;
  return {
    ...old,
    warnings: [
      `${where ?? ""} is the old place for the config. Run vk config migrate to move it to ${configFile(root)}.`,
      ...old.warnings,
    ],
  };
}
