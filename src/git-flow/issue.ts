// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { FlowBranch, FlowContext } from "../types/index.js";

/** Git removes this setting together with the branch. */
const key = (branch: string): string => `branch.${branch}.vk-issue`;

/** Reads an issue number such as `12` or `#12`. */
export function issueNumber(text: string): number {
  const digits = /^#?([1-9]\d{0,8})$/.exec(text)?.[1];
  if (!digits) {
    throw new CliError(`"${text}" is not an issue number.`);
  }
  return Number(digits);
}

/** The issue in a branch name such as `12-add-login`. */
export const issueInName = (name: string): number | null =>
  Number(/^([1-9]\d{0,8})-/.exec(name)?.[1] ?? 0) || null;

/** Remembers the issue of a branch. Zero means that it has none, whatever its name says. */
export function saveIssue(flow: FlowContext, branch: string, issue: number | null): void {
  flow.vcs.saveSetting(key(branch), String(issue ?? 0));
}

/** The issue of a branch: the one it was started with, or the number in its name. */
export function issueOf(flow: FlowContext, { branch, name }: FlowBranch): number | null {
  const saved = flow.vcs.readSetting(key(branch), "repo");
  return saved ? Number(saved) || null : issueInName(name);
}
