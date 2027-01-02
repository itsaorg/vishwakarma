// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { tempTree } from "../helpers.js";
import { git, type Setup } from "./git-repo.js";

export const URL = "https://x/1";
export const reply = (value: unknown) => ({ code: 0, stdout: JSON.stringify(value) });

/** Makes gh show one pull request, and merge it on origin when asked to. */
export function serve(repo: Setup, branch: string, target: string, over: object = {}): void {
  const { gh, origin } = repo;
  const remote = origin ?? "";
  const list = (state: string, oid: string | null) =>
    reply([
      {
        url: URL,
        state,
        headRefOid: git(remote, "rev-parse", branch),
        mergeCommit: oid ? { oid } : null,
      },
    ]);
  gh["pr list"] = list("OPEN", null);
  gh["pr view"] = reply({
    number: 1,
    title: "t",
    url: URL,
    state: "OPEN",
    isDraft: false,
    headRefName: branch,
    headRefOid: git(remote, "rev-parse", branch),
    baseRefName: target,
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
    author: { login: "ana" },
    statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
    ...over,
  });
  Object.defineProperty(gh, "pr merge", {
    configurable: true,
    get: () => {
      const clone = path.join(tempTree(), "clone");
      git(path.dirname(clone), "clone", "-q", "-b", target, remote, clone);
      git(clone, "merge", "-q", "--no-ff", "-m", "Merge", `origin/${branch}`);
      git(clone, "push", "-q", "origin", target);
      gh["pr list"] = list("MERGED", git(clone, "rev-parse", "HEAD"));
      return { code: 0, stdout: "" };
    },
  });
}

/** What gh answers about an issue. */
export const issue = (state: string, number = 12) =>
  reply({ number, title: "Add login", state, assignees: [{ login: "ana" }] });
