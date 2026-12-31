// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CheckState, GhRunner, GithubRepo, MergeRequest } from "../types/index.js";
import { gh } from "./client.js";

const pullSchema = z.object({
  number: z.int(),
  title: z.string(),
  url: z.string(),
  state: z.enum(["OPEN", "MERGED", "CLOSED"]),
  isDraft: z.boolean(),
  headRefName: z.string(),
  headRefOid: z.string(),
  isCrossRepository: z.boolean().optional(),
  baseRefName: z.string(),
  mergeStateStatus: z.string(),
  mergeable: z.string().optional(),
  reviewDecision: z.string().nullable(),
  author: z.object({ login: z.string() }).nullable(),
  statusCheckRollup: z
    .array(
      z.object({
        name: z.string().optional(),
        context: z.string().optional(),
        status: z.string().nullish(),
        conclusion: z.string().nullish(),
        state: z.string().nullish(),
      }),
    )
    .nullable(),
});
const FIELDS = Object.keys(pullSchema.shape).join(",");
const POLL_MS = 20_000;
/** GitHub needs a moment to report the first check of a new pull request. */
const NO_CHECKS_MS = 90_000;

/** What `gh` tells about a pull request. */
export type Pull = z.infer<typeof pullSchema>;

/** Reads a pull request by its number, its address or its branch. */
export function viewPull(repo: GhRunner, id: string): Pull {
  return pullSchema.parse(JSON.parse(gh(repo, ["pr", "view", id, "--json", FIELDS])));
}

/** Lists the open pull requests. */
export function openPulls(repo: GhRunner, filter: string[] = []): Pull[] {
  const args = ["pr", "list", "--state", "open", "--limit", "100", ...filter, "--json", FIELDS];
  return z.array(pullSchema).parse(JSON.parse(gh(repo, args)));
}

/** Sums up the checks. `failed` wins over `pending`, because waiting would not help. */
export function checkState(pull: Pull): CheckState {
  const states = (pull.statusCheckRollup ?? []).map(({ status, conclusion, state }) => {
    if (status && status !== "COMPLETED") {
      return "pending";
    }
    const result = conclusion ?? state ?? "";
    if (["SUCCESS", "NEUTRAL", "SKIPPED"].includes(result)) {
      return "green";
    }
    return ["", "PENDING", "EXPECTED"].includes(result) ? "pending" : "failed";
  });
  return (["failed", "pending", "green"] as const).find((item) => states.includes(item)) ?? "none";
}

/** Whether a pull request must take in its base branch first. */
export const isBehind = ({ mergeStateStatus }: Pull): boolean =>
  ["BEHIND", "DIRTY"].includes(mergeStateStatus);

/** Whether Git cannot merge the base branch by itself. Null while GitHub still works that out. */
export const hasConflict = ({ mergeStateStatus, mergeable }: Pull): boolean | null =>
  mergeStateStatus === "DIRTY" || mergeable === "CONFLICTING"
    ? true
    : mergeable === "UNKNOWN" || mergeStateStatus === "UNKNOWN"
      ? null
      : false;

/** Refuses to merge a pull request that is not ready for it. */
export function assertMergeable(repo: GhRunner, pull: Pull, request: MergeRequest): void {
  const stop = (why: string): never => {
    throw new CliError(`${pull.url} ${why}`, ExitCode.blocked);
  };
  if (pull.isDraft) {
    stop("is a draft.");
  }
  const checks = checkState(pull);
  if (checks === "failed" || checks === "pending") {
    stop(
      checks === "failed"
        ? "has a check that failed."
        : `still has checks running. Wait with: vk gh:pr:checks ${String(pull.number)} --watch`,
    );
  }
  const expectsChecks = existsSync(path.join(repo.root, ".github", "workflows"));
  if (checks === "none" && expectsChecks && !request.allowNoChecks) {
    stop("has no checks yet. If none will come, pass --allow-no-checks.");
  }
  if (pull.reviewDecision === "CHANGES_REQUESTED" && !request.admin) {
    stop("has a review that asks for changes.");
  }
  if (pull.reviewDecision !== "APPROVED" && !request.allowUnapproved) {
    stop("has no approving review. If you work alone, pass --allow-unapproved.");
  }
}

/** Merges with a merge commit, and only the commit that was checked. */
export function mergePull(repo: GhRunner, pull: Pull, admin = false): void {
  const args = ["pr", "merge", pull.url, "--merge", "--match-head-commit", pull.headRefOid];
  gh(repo, [...args, ...(admin ? ["--admin"] : [])]);
}

/** Deletes a branch on GitHub. It may already be gone, because GitHub can do that itself. */
export function deleteRemoteBranch(repo: GithubRepo, branch: string): void {
  const path = `repos/${repo.owner}/${repo.repo}/git/refs/heads/${branch}`;
  repo.context.exec("gh", ["api", "--method", "DELETE", path], repo.root);
}

/**
 * Waits until the checks of a pull request are done, and returns it with their result. With
 * `upToDate` it also waits until the branch has taken in its base.
 */
export async function waitForChecks(
  repo: GhRunner,
  id: string,
  minutes = 30,
  upToDate = false,
): Promise<Pull> {
  for (let waited = 0; ; waited += POLL_MS) {
    const pull = viewPull(repo, id);
    const checks = upToDate && isBehind(pull) ? "pending" : checkState(pull);
    if (
      checks === "green" ||
      checks === "failed" ||
      (checks === "none" && waited >= NO_CHECKS_MS)
    ) {
      return pull;
    }
    if (waited >= minutes * 60_000) {
      throw new CliError(`The checks of ${pull.url} did not finish in ${String(minutes)} minutes.`);
    }
    repo.context.progress?.(`Waiting for the checks of ${pull.url}`);
    await repo.context.sleep(POLL_MS);
  }
}
