// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Splits a version into its three numbers and its prerelease. Returns null for anything else. */
function parse(version: string): { core: number[]; pre: string } | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?(?:\+[\w.-]+)?$/.exec(version.trim());
  return match
    ? { core: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] ?? "" }
    : null;
}

/** Compares two versions. A prerelease comes before its release, and text that is no version first. */
export function compareVersions(a: string, b: string): number {
  const left = parse(a);
  const right = parse(b);
  if (!left || !right) {
    return Number(left !== null) - Number(right !== null);
  }
  const index = left.core.findIndex((part, at) => part !== right.core[at]);
  if (index >= 0) {
    return (left.core[index] ?? 0) - (right.core[index] ?? 0);
  }
  if (left.pre === right.pre) {
    return 0;
  }
  if (!left.pre || !right.pre) {
    return left.pre ? -1 : 1;
  }
  return left.pre.localeCompare(right.pre, "en", { numeric: true });
}

/** The highest version of a list, or null when it holds none. */
export function maxVersion(versions: string[]): string | null {
  return (
    versions
      .filter((version) => parse(version))
      .sort(compareVersions)
      .at(-1) ?? null
  );
}
