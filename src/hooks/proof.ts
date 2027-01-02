// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { rmSync, writeFileSync } from "node:fs";
import type { CliContext } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";
import { createGit } from "../vcs/git.js";

/** Enough for the commits of a few branches. */
const KEPT = 30;

interface Proof {
  tree: string;
  command: string;
}

/** A file that cannot be read only means that the commands run once more. */
function readProofs(file: string): Proof[] {
  let raw: unknown;
  try {
    raw = readJson(file);
  } catch {
    return [];
  }
  return (Array.isArray(raw) ? raw : []).flatMap((item): Proof[] =>
    isRecord(item) && typeof item.tree === "string" && typeof item.command === "string"
      ? [{ tree: item.tree, command: item.command }]
      : [],
  );
}

/**
 * Remembers that these commands passed for exactly the files of the next commit. A file that is
 * not part of the commit could be why they passed, so then nothing is remembered.
 */
export function remember(commands: readonly string[], root: string, context: CliContext): void {
  const vcs = createGit(context, root);
  const file = vcs.ownFile("vk-checked.json");
  const tree = vcs.hasUnstaged() ? null : vcs.stagedTree();
  if (file === null || tree === null || commands.length === 0) {
    return;
  }
  const isNew = ({ tree: other, command }: Proof): boolean =>
    other !== tree || !commands.includes(command);
  const proofs = [
    ...readProofs(file).filter(isNew),
    ...commands.map((command) => ({ tree, command })),
  ];
  try {
    writeFileSync(file, `${JSON.stringify(proofs.slice(-KEPT), null, 2)}\n`);
  } catch {
    // Without the file, the push only checks again.
    rmSync(file, { force: true });
  }
}

/** The commands that did not pass yet for the files of each of these commits. */
export function unproven(
  commands: readonly string[],
  commits: readonly string[],
  root: string,
  context: CliContext,
): string[] {
  const vcs = createGit(context, root);
  const file = vcs.ownFile("vk-checked.json");
  const trees = commits.map((commit) => vcs.treeOf(commit));
  if (file === null || trees.length === 0) {
    return [...commands];
  }
  const proofs = readProofs(file);
  return commands.filter(
    (command) =>
      !trees.every((tree) =>
        proofs.some((proof) => proof.tree === tree && proof.command === command),
      ),
  );
}
