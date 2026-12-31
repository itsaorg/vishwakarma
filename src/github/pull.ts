// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CheckState, Pull } from "../types/index.js";

const checkSchema = z.object({
  name: z.string().optional(),
  context: z.string().optional(),
  status: z.string().nullish(),
  conclusion: z.string().nullish(),
  state: z.string().nullish(),
});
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
  statusCheckRollup: z.array(checkSchema).nullable(),
});

/** The fields that `gh` must send for a pull request. */
export const PULL_FIELDS = Object.keys(pullSchema.shape).join(",");

/** Sums up the checks. `failed` wins over `pending`, because waiting would not help. */
function sumChecks(checks: z.infer<typeof checkSchema>[]): CheckState {
  const states = checks.map(({ status, conclusion, state }) => {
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

const REVIEWS: Record<string, Pull["review"]> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "changes-requested",
  REVIEW_REQUIRED: "review-required",
};
const STATES = { OPEN: "open", MERGED: "merged", CLOSED: "closed" } as const;

/** Reads what `gh` tells about a pull request. */
export function readPullAnswer(answer: unknown): Pull {
  const pull = pullSchema.parse(answer);
  const { mergeStateStatus: merge, mergeable } = pull;
  const checks = pull.statusCheckRollup ?? [];
  return {
    number: pull.number,
    title: pull.title,
    url: pull.url,
    state: STATES[pull.state],
    draft: pull.isDraft,
    author: pull.author?.login ?? null,
    head: pull.headRefName,
    headCommit: pull.headRefOid,
    fork: pull.isCrossRepository ?? false,
    base: pull.baseRefName,
    behind: ["BEHIND", "DIRTY"].includes(merge),
    conflict:
      merge === "DIRTY" || mergeable === "CONFLICTING"
        ? true
        : mergeable === "UNKNOWN" || merge === "UNKNOWN"
          ? null
          : false,
    review: REVIEWS[pull.reviewDecision ?? ""] ?? null,
    checks: checks.map((item) => ({
      name: item.name ?? item.context ?? "",
      result: (item.conclusion || item.state || item.status || "unknown").toLowerCase(),
    })),
    checkState: sumChecks(checks),
  };
}
