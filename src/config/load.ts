// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { CliError } from "../cli/cli-error.js";
import type { ConfigSource, DevenvConfig, LoadedConfig } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { devenvConfigSchema } from "./schema.js";

/** Validates a raw config and names the file, the field and the reason when it is wrong. */
export function parseConfig(raw: unknown, label: string): DevenvConfig {
  const result = devenvConfigSchema.safeParse(raw);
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
function withoutSchema(config: DevenvConfig): DevenvConfig {
  const copy = { ...config };
  delete copy.$schema;
  return copy;
}

/**
 * Loads the config of a repo. `.devenv/devenv.json` wins over the `devenv` key in
 * `package.json`, and a warning says so when the two disagree.
 */
export function loadConfig(root: string): LoadedConfig {
  const primary = path.join(root, ".devenv", "devenv.json");
  const manifest = path.join(root, "package.json");
  const rawPrimary = readJson(primary);
  const pkg = readJson(manifest);
  const rawFallback = isRecord(pkg) ? pkg.devenv : undefined;

  const found = (config: DevenvConfig, source: ConfigSource, warnings: string[]): LoadedConfig => ({
    config,
    source,
    file: source === "devenv.json" ? primary : manifest,
    warnings,
  });

  if (rawPrimary === undefined) {
    return rawFallback === undefined
      ? { config: null, source: null, file: null, warnings: [] }
      : found(parseConfig(rawFallback, `"devenv" in ${manifest}`), "package.json", []);
  }

  const config = parseConfig(rawPrimary, primary);
  if (rawFallback === undefined) {
    return found(config, "devenv.json", []);
  }
  const fallback = devenvConfigSchema.safeParse(rawFallback);
  const same =
    fallback.success && isDeepStrictEqual(withoutSchema(config), withoutSchema(fallback.data));
  return found(
    config,
    "devenv.json",
    same
      ? []
      : [
          `${primary} and the "devenv" key in ${manifest} disagree. Using devenv.json; remove or update the key.`,
        ],
  );
}
