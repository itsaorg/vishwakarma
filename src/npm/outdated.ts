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

const LEVELS = ["major", "minor", "patch"];

interface IgnoreRule {
  name: RegExp;
  levels: string[];
}

/** The updates that `.github/dependabot.yml` leaves out on purpose. */
function ignoreRules(root: string): IgnoreRule[] {
  const file = path.join(root, ".github", "dependabot.yml");
  const rules: IgnoreRule[] = [];
  for (const raw of existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : []) {
    const line = raw.replace(/(?:^|\s)#.*$/, "");
    const name = /^\s*-\s*dependency-name:\s*["']?([^"'\s]+)/.exec(line)?.[1];
    if (name) {
      // In a rule, `*` stands for any text.
      const parts = name.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
      rules.push({ name: new RegExp(`^${parts.join(".*")}$`), levels: [] });
    }
    for (const [, level = ""] of line.matchAll(/version-update:semver-(major|minor|patch)/g)) {
      rules.at(-1)?.levels.push(level);
    }
  }
  return rules;
}

/** The first part of the version that differs, or undefined for a prerelease of the same one. */
function updateLevel(from: string, to: string): string | undefined {
  const [a = [], b = []] = [from, to].map((version) => version.split(/[-+]/)[0]?.split("."));
  return LEVELS.find((_, index) => a[index] !== b[index]);
}

/** Tells whether Dependabot skips this update. A rule without levels covers all of them. */
function isIgnored(rules: IgnoreRule[], name: string, from: string, to: string): boolean {
  const level = updateLevel(from, to);
  return rules.some(
    (rule) =>
      rule.name.test(name) &&
      (rule.levels.length === 0 || (level !== undefined && rule.levels.includes(level))),
  );
}

/** Lists the packages that are behind. `debt` is false for an update that the repo skips. */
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
  const rules = ignoreRules(root);
  return Object.entries(parsed.data)
    .flatMap(([name, found]) => [found].flat().map((item) => ({ name, ...item })))
    .map(({ name, current = null, wanted, latest }) => ({
      name,
      current,
      wanted,
      latest,
      debt:
        current === null ||
        [wanted, latest].some((to) => to !== current && !isIgnored(rules, name, current, to)),
    }));
}
