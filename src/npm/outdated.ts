// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, OutdatedPackage } from "../types/index.js";
import { npm } from "./client.js";

const entry = z.object({ current: z.string().optional(), wanted: z.string(), latest: z.string() });
// In a workspace, npm lists a package once for each place that uses it.
const outdatedSchema = z.record(z.string(), z.union([entry, z.array(entry)]));

/** The packages whose major updates `.github/dependabot.yml` leaves out on purpose. */
function ignoredMajors(root: string): Set<string> {
  const file = path.join(root, ".github", "dependabot.yml");
  const names = new Set<string>();
  let last: string | undefined;
  for (const line of existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : []) {
    last = /^\s*-\s*dependency-name:\s*["']?([^"'\s#]+)/.exec(line)?.[1] ?? last;
    if (last && /^[^#]*version-update:semver-major/.test(line)) {
      names.add(last);
    }
  }
  return names;
}

/** Lists the packages that are behind. `debt` is false for a major that the repo skips. */
export function outdated(context: CliContext, root: string): OutdatedPackage[] {
  const { code, stdout, stderr } = npm(context, root, ["outdated", "--json"]);
  let raw: unknown;
  try {
    raw = JSON.parse(stdout.trim() || "{}");
  } catch {
    raw = null;
  }
  const parsed = outdatedSchema.safeParse(raw);
  // npm exits with 1 when something is behind, and also when it fails.
  if (!parsed.success || code === null || (code !== 0 && stdout.trim() === "")) {
    throw new CliError(`npm could not check the dependencies: ${stderr.trim()}`);
  }
  const ignored = ignoredMajors(root);
  return Object.entries(parsed.data)
    .flatMap(([name, found]) => [found].flat().map((item) => ({ name, ...item })))
    .map(({ name, current = null, wanted, latest }) => ({
      name,
      current,
      wanted,
      latest,
      debt: current !== wanted || !ignored.has(name),
    }));
}
