// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { DeployTarget } from "../types/index.js";
import { isRecord } from "../util/read-json.js";

/** Builds target selection flags for Wrangler commands. */
export function targetArgs(target: DeployTarget, environment?: string): string[] {
  const args = target.config ? ["--config", target.config] : ["--name", target.app];
  return environment ? [...args, "--env", environment] : args;
}

/** Extracts a JSON array from stdout, tolerating `{ result: [...] }` or banner lines. */
export function extractJsonArray(output: string): unknown[] | null {
  const trimmed = output.trim();
  if (!trimmed) {
    return null;
  }
  const unwrap = (value: unknown): unknown[] | null => {
    if (Array.isArray(value)) {
      return value as unknown[];
    }
    if (isRecord(value) && Array.isArray(value.result)) {
      return value.result as unknown[];
    }
    return null;
  };
  try {
    return unwrap(JSON.parse(trimmed));
  } catch {
    const start = trimmed.indexOf("[");
    const end = trimmed.lastIndexOf("]");
    if (start === -1 || end <= start) {
      return null;
    }
    try {
      return unwrap(JSON.parse(trimmed.slice(start, end + 1)));
    } catch {
      return null;
    }
  }
}
