// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type {
  FlowIssue,
  HostedIssue,
  IssueDraft,
  Milestone,
  Pull,
  PullDraft,
  PullFilter,
  PullOutcome,
  Visibility,
  WorkflowRun,
} from "../types/index.js";

/**
 * Everything `vk` asks of the place that hosts a repo: issues, pull requests, checks, releases
 * and the repo itself. GitHub is the first adapter. The cards have a port of their own, `Board`.
 *
 * Methods throw a `CliError` when they fail.
 */
export interface CodeHost {
  readonly owner: string;
  readonly repo: string;
  /** Such as `acme/app`. */
  readonly name: string;

  /** Checks a login. `@me` becomes the account that is signed in. */
  login: (text: string) => string;

  readIssue: (number: number) => FlowIssue;
  /** An issue with the id that the board needs. */
  hostedIssue: (number: number) => HostedIssue;
  hostedIssues: () => HostedIssue[];
  createIssue: (issue: IssueDraft) => { number: number; url: string };
  closeIssue: (number: number) => void;
  /** Comments on an issue or a pull request, and returns the address of the comment. */
  comment: (number: number, body: string) => string;
  /** Assigns people to an issue or a pull request, and returns everybody it has then. */
  assign: (number: number, logins: string[]) => string[];
  labels: () => string[];
  /** The milestones of this repo, or of another one of the same owner. */
  milestones: (state: "open" | "all", repo?: string) => Milestone[];
  createMilestone: (title: string, description: string | null, due: string | null) => Milestone;

  /** Reads a pull request by its number, its address or its branch. */
  readPull: (id: string) => Pull;
  /** The newest pull request from one branch to another, whatever its state, or null. */
  lastPull: (head: string, base: string) => PullOutcome | null;
  /** The open pull requests, 100 at most. */
  openPulls: (filter?: PullFilter) => Pull[];
  /** Opens a pull request and returns its address. */
  createPull: (pull: PullDraft) => string;
  editPull: (number: number, change: { title?: string; body?: string }) => void;
  /** Approves a pull request. A host refuses that for one's own, so that becomes a comment. */
  reviewPull: (pull: Pull, body: string) => "approved" | "commented";
  /** Merges with a merge commit, and only the commit that was checked. */
  mergePull: (pull: Pull, admin?: boolean) => void;
  closePull: (pull: Pull) => void;
  /** Deletes a branch. It may already be gone, because a host can do that itself. */
  deleteBranch: (branch: string) => void;

  /** The newest run of a workflow, for a branch or tag when one is given. */
  newestRun: (workflow: string, ref?: string) => WorkflowRun | null;
  readRun: (id: number) => WorkflowRun;
  /** Shows the logs of a run to a person. False when they could not be read. */
  showLogs: (id: number, all: boolean) => boolean;
  rerun: (id: number, all: boolean) => void;
  /** The page of the release of a tag, or null. */
  releaseUrl: (tag: string) => string | null;
  /** Whether a container image with one of these tags exists. Null when the host does not tell. */
  hasImage: (tags: string[]) => boolean | null;

  /** Null when the repo does not exist. */
  visibility: () => string | null;
  setVisibility: (visibility: Visibility) => void;
  createRepo: (visibility: Visibility, description: string) => void;
  /** The address to clone from and push to, the way this person has it set. */
  cloneUrl: () => string;
  /** Makes a branch the default one, and allows merge commits only. */
  allowMergeCommitsOnly: (defaultBranch: string) => void;
}
