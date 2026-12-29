#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Thin `gh` wrapper shared by the repo, project and issue scripts.
 *
 * @module gh-client
 */

import { spawnSync } from "node:child_process";
import { repoRoot } from "../../../lib/tool-lib.mjs";

/**
 * Runs `gh` without a shell, so titles and bodies need no quoting.
 *
 * @param {string[]} args - Arguments after `gh`.
 * @param {string} [input] - Text for stdin.
 * @returns {string} Trimmed stdout.
 */
export function gh(args, input) {
  const result = spawnSync("gh", args, { cwd: repoRoot, encoding: "utf8", input });
  if (result.status !== 0) {
    const reason = String(result.stderr || result.stdout || result.error || "").trim();
    throw new Error(`gh ${args.slice(0, 2).join(" ")} failed: ${reason}`);
  }
  return String(result.stdout).trim();
}

/**
 * Sends one GraphQL request with JSON variables.
 *
 * @param {string} query - GraphQL document.
 * @param {Record<string, unknown>} [variables] - Variables.
 * @returns {any} The `data` object.
 */
export function graphql(query, variables = {}) {
  const raw = gh(["api", "graphql", "--input", "-"], JSON.stringify({ query, variables }));
  const parsed = JSON.parse(raw);
  if (parsed.errors) {
    throw new Error(parsed.errors.map((/** @type {any} */ error) => error.message).join("; "));
  }
  return parsed.data;
}

/**
 * Reads the value after a flag.
 *
 * @param {string[]} args - CLI arguments.
 * @param {string} name - Flag name, for example `--dir`.
 * @returns {string | undefined} The value.
 */
export function flagValue(args, name) {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
}
