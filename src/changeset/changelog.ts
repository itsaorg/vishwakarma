// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** The anchor GitHub gives a heading. Emojis fall away, and their space becomes a dash. */
export const anchor = (heading: string): string =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replaceAll(" ", "-");

const KINDS: Record<string, string> = {
  "### Major Changes": "### 💥 Major Changes",
  "### Minor Changes": "### ✨ Minor Changes",
  "### Patch Changes": "### 🩹 Patch Changes",
};
const LINK = /^(\s*- \[(.+)\])\(#.*\)$/;

/**
 * Gives the headings of Changesets an emoji. It also repairs the tables of contents: several
 * changesets use the same headings, and GitHub numbers those from the top of the file.
 */
export function prettifyChangelog(text: string): string {
  const lines = text.split(/\r?\n/).map((line) => KINDS[line] ?? line);
  const seen = new Map<string, number>();
  let open: number[] = [];
  let fenced = false;
  lines.forEach((line, at) => {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced;
    }
    if (fenced) {
      return;
    }
    if (LINK.test(line)) {
      open.push(at);
      return;
    }
    const heading = /^\s*(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (!heading) {
      return;
    }
    const [, level = "", title = ""] = heading;
    if (level.length < 3) {
      // A new version starts, so the links above it have no heading left to find.
      open = [];
    }
    const base = anchor(title);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const target = count === 0 ? base : `${base}-${String(count)}`;
    const link = open.find((index) => LINK.exec(lines[index] ?? "")?.[2] === title);
    if (link !== undefined) {
      lines[link] = (lines[link] ?? "").replace(LINK, `$1(#${target})`);
      open = open.filter((index) => index !== link);
    }
  });
  return lines.join("\n");
}

/**
 * The text of one version, or nothing when the changelog lacks it. The tables of contents stay
 * out, because the headings of a GitHub Release page cannot be linked to.
 */
export function releaseNotes(text: string, version: string): string | null {
  const notes: string[] = [];
  let fenced = false;
  let inside = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced;
    }
    if (!fenced && /^## /.test(line)) {
      inside = line.slice(3).trim() === version;
    } else if (inside && (fenced || !LINK.test(line))) {
      notes.push(line);
    }
  }
  return (
    notes
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() || null
  );
}
