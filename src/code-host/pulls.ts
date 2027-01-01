// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, MergeRequest, Pull } from "../types/index.js";
import type { CodeHost } from "./code-host.js";

const POLL_MS = 20_000;
/** A host needs a moment to report the first check of a new pull request. */
const NO_CHECKS_MS = 90_000;

/** Refuses to merge a pull request that is not ready for it. */
export function assertMergeable(root: string, pull: Pull, request: MergeRequest): void {
  const stop = (why: string): never => {
    throw new CliError(`${pull.url} ${why}`, ExitCode.blocked);
  };
  if (pull.draft) {
    stop("is a draft.");
  }
  const { checkState: checks } = pull;
  if (checks === "failed" || checks === "pending") {
    stop(
      checks === "failed"
        ? "has a check that failed."
        : `still has checks running. Wait with: vk gh:pr:checks ${String(pull.number)} --watch`,
    );
  }
  const expectsChecks = existsSync(path.join(root, ".github", "workflows"));
  if (checks === "none" && expectsChecks && !request.allowNoChecks) {
    stop("has no checks yet. If none will come, pass --allow-no-checks.");
  }
  if (pull.review === "changes-requested" && !request.admin) {
    stop("has a review that asks for changes.");
  }
  if (pull.review !== "approved" && !request.allowUnapproved) {
    stop("has no approving review. If you work alone, pass --allow-unapproved.");
  }
}

/**
 * Waits until the checks of a pull request are done, and returns it with their result. With
 * `upToDate` it also waits until the branch has taken in its base.
 */
export async function waitForChecks(
  host: CodeHost,
  context: CliContext,
  id: string,
  minutes = 30,
  upToDate = false,
): Promise<Pull> {
  for (let waited = 0; ; waited += POLL_MS) {
    const pull = host.readPull(id);
    const checks = upToDate && pull.behind ? "pending" : pull.checkState;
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
    context.progress?.(`Waiting for the checks of ${pull.url}`);
    await context.sleep(POLL_MS);
  }
}
