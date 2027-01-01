// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { WorkflowRun } from "../types/index.js";

const runSchema = z.object({
  databaseId: z.int(),
  displayTitle: z.string(),
  headBranch: z.string().nullable(),
  status: z.string(),
  conclusion: z.string().nullable(),
  url: z.string(),
});

/** The fields that `gh` must send for a run. */
export const RUN_FIELDS = Object.keys(runSchema.shape).join(",");

/** Reads what `gh` tells about a run. Its conclusion is empty while it runs. */
export function readRunAnswer(answer: unknown): WorkflowRun {
  const run = runSchema.parse(answer);
  return {
    id: run.databaseId,
    title: run.displayTitle,
    ref: run.headBranch,
    status: run.status,
    conclusion: run.conclusion || null,
    url: run.url,
  };
}
