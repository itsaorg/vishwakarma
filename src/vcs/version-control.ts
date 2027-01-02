// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Worktree } from "../types/index.js";

/**
 * Everything `vk` asks of a version control system. Git is the first adapter. Commands know only
 * this port, so another system can take its place.
 *
 * Methods throw a `CliError` when they fail. The ones that return a boolean or null do not.
 * `remote` always means the shared copy that everybody publishes to.
 */
export interface VersionControl {
  /** The folder that every method works in. */
  readonly folder: string;
  /** The same repo or another one, seen from a different folder. */
  at: (folder: string) => VersionControl;

  isRepo: () => boolean;
  /** Copies a repo into a folder, where a person can watch it. False when that fails. */
  clone: (url: string, folder: string, branch?: string) => boolean;
  /** The main checkout, which owns the linked worktrees. */
  mainCheckout: () => string;
  /** This folder as it is in the main checkout. Without one, this folder itself. */
  inMainCheckout: () => string;
  /** The address of the remote, or null when there is none. */
  remoteUrl: () => string | null;
  addRemote: (url: string) => void;

  /** The branch that is checked out, or an empty string. */
  currentBranch: () => string;
  isBranchName: (name: string) => boolean;
  hasBranch: (branch: string) => boolean;
  /** Whether the last fetch saw this branch on the remote. */
  hasRemoteBranch: (branch: string) => boolean;
  /** Asks the remote itself. */
  isOnRemote: (branch: string) => boolean;
  /** How the remote's copy of a branch is called here. */
  remoteBranch: (branch: string) => string;
  /** The branches that start with a text, as the last fetch saw them on the remote. */
  remoteBranches: (prefix: string) => string[];
  createBranch: (branch: string, from: string) => void;
  /** Lets a branch point to another commit, whatever it points to now. */
  moveBranch: (branch: string, commit: string) => void;
  deleteBranch: (branch: string) => void;
  /** Deletes a branch only while it still points to this commit. */
  deleteBranchAt: (branch: string, commit: string) => void;
  /** Lets a branch follow its copy on the remote. */
  follow: (branch: string) => void;
  /** How many commits a branch and its copy on the remote have on their own. */
  distance: (branch: string) => { ahead: number; behind: number };

  switchTo: (branch: string) => void;
  switchToNew: (branch: string, from: string) => void;
  /** Leaves the branch, and keeps the files. */
  detach: () => void;

  worktrees: () => Worktree[];
  addWorktree: (folder: string, branch: string, from: string) => void;
  /** A checkout without a branch. */
  addDetachedWorktree: (folder: string, commit: string) => void;
  removeWorktree: (folder: string) => void;
  /** Also removes one with changes, and never throws. */
  dropWorktree: (folder: string) => void;

  /** Whether a checkout has work that is not committed. `tracked` leaves new files out. */
  hasChanges: (only?: "tracked") => boolean;
  stageAll: () => void;
  stagedFiles: () => string[];
  /** Every file that `stageAll` would take in. */
  changedFiles: () => string[];
  /** Changed and new files that match a pattern such as `CHANGELOG.md`, in any folder. */
  changedFilesNamed: (name: string) => string[];
  /** Commits what is staged. False when a hook or the system refused. */
  commit: (message: { text: string } | { file: string }) => boolean;

  /** The commit behind a name, or null when there is none. */
  resolve: (name: string) => string | null;
  /** What stands for all files of a commit. Two commits with the same files have the same. */
  treeOf: (commit: string) => string | null;
  /** The same for the files that the next commit gets. */
  stagedTree: () => string | null;
  /** Whether a file is new or changed, and not staged. */
  hasUnstaged: () => boolean;
  /** Where `vk` keeps a file of its own, which all worktrees share and no commit takes in. */
  ownFile: (name: string) => string | null;
  /** Whether a branch has a commit. */
  contains: (branch: string, commit: string) => boolean;
  /** The first lines of the commits that `from` does not have, oldest first. */
  subjects: (from: string, to: string) => string[];
  /** Files that a branch added or changed since it left `from`, inside a folder of the repo. */
  filesChangedIn: (folder: string, from: string, branch: string) => string[];
  hasFile: (branch: string, file: string) => boolean;
  listFolder: (branch: string, folder: string) => string[];
  readFile: (branch: string, file: string) => string;

  /** Gets the newest state of the remote, or of one branch of it. */
  fetch: (branch?: string) => void;
  /** Moves the checked-out branch forward to its copy on the remote. False when it cannot. */
  pull: (branch: string) => boolean;
  /** Moves the checked-out branch forward to a commit. */
  fastForward: (commit: string) => void;
  /** Merges with a merge commit. False when there is a conflict. */
  merge: (commit: string, message: string) => boolean;
  /** Merges where a person can watch it, and leaves a conflict for them to solve. */
  mergeOpenly: (commit: string) => boolean;
  /** Publishes branches, and lets them follow the remote. */
  publish: (...branches: string[]) => void;
  /** Moves a branch on the remote to a commit. */
  pushCommit: (commit: string, branch: string) => void;
  pushTag: (tag: string) => void;
  deleteRemoteBranch: (branch: string) => void;

  tags: (prefix: string) => string[];
  /** The commit of a tag, or null. */
  tagCommit: (tag: string) => string | null;
  createTag: (tag: string, message: string, commit?: string) => void;

  /** Reads a setting of this repo, or of this person. An empty string when it is not set. */
  readSetting: (key: string, scope?: "repo" | "person") => string;
  saveSetting: (key: string, value: string) => void;
  /** The command that saves a setting of this person, so that they can see it first. */
  personalSetting: (key: string, value: string) => [string, ...string[]];

  /** Where the hooks of this repo are, or null outside a repo. */
  hooksFolder: () => string | null;
  /** Whether this repo has any commit. */
  hasCommits: () => boolean;
  /** Whether a merge waits to be finished. */
  isMerging: () => boolean;
  /** Whether the system keeps this file, or a file in this folder. Null when it cannot tell. */
  tracks: (file: string) => boolean | null;
  ignores: (file: string) => boolean;
}
