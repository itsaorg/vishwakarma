// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { gh } from "../github/client.js";
import type { FlowBranch, FlowContext, FlowIssue } from "../types/index.js";

const issueSchema = z.object({
  number: z.int(),
  title: z.string(),
  state: z.enum(["OPEN", "CLOSED"]),
  assignees: z.array(z.object({ login: z.string() })),
});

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

/** Reads an issue from GitHub. */
export function readIssue(flow: FlowContext, issue: number): FlowIssue {
  const args = ["issue", "view", String(issue), "--json", "number,title,state,assignees"];
  const found = issueSchema.parse(
    JSON.parse(gh({ context: flow.cli, root: flow.root }, args)) as unknown,
  );
  return { ...found, assignees: found.assignees.map(({ login }) => login) };
}

/** The issue in a branch name such as `12-add-login`. */
export const issueInName = (name: string): number | null =>
  Number(/^([1-9]\d{0,8})-/.exec(name)?.[1] ?? 0) || null;

/** Remembers the issue of a branch. Zero means that it has none, whatever its name says. */
export function saveIssue(flow: FlowContext, branch: string, issue: number | null): void {
  flow.cli.exec("git", ["config", "--local", key(branch), String(issue ?? 0)], flow.root);
}

/** The issue of a branch: the one it was started with, or the number in its name. */
export function issueOf(flow: FlowContext, { branch, name }: FlowBranch): number | null {
  const saved = flow.cli.exec("git", ["config", "--local", "--get", key(branch)], flow.root);
  return saved.code === 0 ? Number(saved.stdout.trim()) || null : issueInName(name);
}
