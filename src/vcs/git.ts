// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, ExecResult } from "../types/index.js";
import type { VersionControl } from "./version-control.js";

const REMOTE = "origin";

/** Version control with Git. This is the only file that runs `git`. */
export function createGit(
  context: Pick<CliContext, "exec" | "run">,
  folder: string,
): VersionControl {
  const ask = (...args: string[]): ExecResult => context.exec("git", args, folder);
  const ok = (...args: string[]): boolean => ask(...args).code === 0;
  /** Runs a quick command and returns its output, or throws with Git's own message. */
  const git = (...args: string[]): string => {
    const { code, stdout, stderr } = ask(...args);
    if (code !== 0) {
      throw new CliError(`git ${args.join(" ")} failed: ${stderr.trim()}`);
    }
    return stdout.trim();
  };
  const watch = (...args: string[]): number | null => context.run(["git", ...args], folder);
  /** Runs a command that may take a while or start hooks, where a person can watch it. */
  const run = (...args: string[]): void => {
    const code = watch(...args);
    if (code !== 0) {
      throw new CliError(`git ${args.join(" ")} failed with exit code ${String(code)}.`);
    }
  };
  const lines = (text: string): string[] => text.split("\n").filter(Boolean);
  const commitOf = (name: string): string | null => {
    const { code, stdout } = ask("rev-parse", "-q", "--verify", `${name}^{commit}`);
    return code === 0 ? stdout.trim() : null;
  };
  const hasRef = (ref: string): boolean => ok("show-ref", "--verify", "-q", ref);

  return {
    folder,
    at: (other) => createGit(context, other),

    isRepo: () => ok("rev-parse", "--git-dir"),
    clone: (url, target, branch) =>
      watch("clone", ...(branch ? ["--branch", branch] : []), "--", url, target) === 0,
    mainCheckout: () =>
      path.dirname(path.normalize(git("rev-parse", "--path-format=absolute", "--git-common-dir"))),
    inMainCheckout: () => {
      const args = ["--path-format=absolute", "--git-dir", "--git-common-dir", "--show-prefix"];
      const { code, stdout } = ask("rev-parse", ...args);
      const [own, common, prefix = ""] = stdout.split(/\r?\n/);
      // A worktree of a bare repo has no main checkout.
      return code !== 0 || !own || !common || own === common || path.basename(common) !== ".git"
        ? folder
        : path.join(path.dirname(common), prefix);
    },
    remoteUrl: () => {
      const { code, stdout } = ask("remote", "get-url", REMOTE);
      return code === 0 ? stdout.trim() : null;
    },
    addRemote: (url) => void git("remote", "add", REMOTE, url),

    currentBranch: () => git("branch", "--show-current"),
    isBranchName: (name) => ok("check-ref-format", "--branch", name),
    hasBranch: (branch) => hasRef(`refs/heads/${branch}`),
    hasRemoteBranch: (branch) => hasRef(`refs/remotes/${REMOTE}/${branch}`),
    isOnRemote: (branch) => ok("ls-remote", "--exit-code", "--heads", REMOTE, branch),
    remoteBranch: (branch) => `${REMOTE}/${branch}`,
    remoteBranches: (prefix) =>
      lines(git("for-each-ref", "--format=%(refname:lstrip=3)", `refs/remotes/${REMOTE}`)).filter(
        (branch) => branch.startsWith(prefix),
      ),
    createBranch: (branch, from) => void git("branch", "--no-track", branch, from),
    moveBranch: (branch, commit) => void git("branch", "--no-track", "--force", branch, commit),
    deleteBranch: (branch) => void git("branch", "-D", branch),
    deleteBranchAt: (branch, commit) =>
      void ask("update-ref", "-d", `refs/heads/${branch}`, commit),
    follow: (branch) => void git("branch", `--set-upstream-to=${REMOTE}/${branch}`, branch),
    distance: (branch) => {
      const range = `refs/heads/${branch}...refs/remotes/${REMOTE}/${branch}`;
      const counts = git("rev-list", "--left-right", "--count", range).split(/\s+/);
      const [ahead = 0, behind = 0] = counts.map(Number);
      return { ahead, behind };
    },

    switchTo: (branch) => void git("switch", "--quiet", branch),
    switchToNew: (branch, from) => void git("switch", "--quiet", "--no-track", "-c", branch, from),
    detach: () => void git("switch", "--quiet", "--detach"),

    worktrees: () =>
      git("worktree", "list", "--porcelain")
        .split(/\r?\n\r?\n/)
        .flatMap((block) => {
          const place = /^worktree (.+)$/m.exec(block)?.[1];
          const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null;
          return place ? [{ path: path.normalize(place.trim()), branch }] : [];
        }),
    addWorktree: (place, branch, from) =>
      void git("worktree", "add", "--quiet", "--no-track", "-b", branch, place, from),
    addDetachedWorktree: (place, commit) =>
      void git("worktree", "add", "--quiet", "--detach", place, commit),
    removeWorktree: (place) => void git("worktree", "remove", place),
    dropWorktree: (place) => void ask("worktree", "remove", "--force", place),

    hasChanges: (only) =>
      git("status", "--porcelain", ...(only ? ["--untracked-files=no"] : [])) !== "",
    stageAll: () => void git("add", "--all"),
    stagedFiles: () => lines(git("diff", "--cached", "--name-only")),
    changedFiles: () => [
      ...lines(git("diff", "--name-only", "HEAD")),
      ...lines(git("ls-files", "--others", "--exclude-standard", "--full-name")),
    ],
    changedFilesNamed: (name) => {
      const args = ["--modified", "--others", "--exclude-standard", "-z", "--"];
      const found = git("ls-files", ...args, `:(glob)**/${name}`);
      return [...new Set(found.split("\0").filter(Boolean))];
    },
    commit: (message) =>
      watch("commit", ...("file" in message ? ["--file", message.file] : ["-m", message.text])) ===
      0,

    resolve: commitOf,
    treeOf: (commit) => {
      const { code, stdout } = ask("rev-parse", "-q", "--verify", `${commit}^{tree}`);
      return code === 0 ? stdout.trim() : null;
    },
    stagedTree: () => {
      const { code, stdout } = ask("write-tree");
      return code === 0 ? stdout.trim() : null;
    },
    hasUnstaged: () =>
      !ok("diff", "--quiet") || git("ls-files", "--others", "--exclude-standard") !== "",
    ownFile: (name) => {
      const { code, stdout } = ask("rev-parse", "--path-format=absolute", "--git-common-dir");
      return code === 0 ? path.join(path.normalize(stdout.trim()), name) : null;
    },
    contains: (branch, commit) => ok("merge-base", "--is-ancestor", commit, branch),
    subjects: (from, to) => lines(git("log", "--reverse", "--format=%s", `${from}..${to}`)),
    filesChangedIn: (place, from, branch) => {
      const range = `${from}...${branch}`;
      return lines(git("diff", "--name-only", "--diff-filter=AMR", range, "--", `:/${place}`));
    },
    hasFile: (branch, file) => ok("cat-file", "-e", `${branch}:${file}`),
    listFolder: (branch, place) => lines(git("ls-tree", "--name-only", `${branch}:${place}`)),
    readFile: (branch, file) => git("show", `${branch}:${file}`),

    fetch: (branch) => {
      const only = branch ? [`+refs/heads/${branch}:refs/remotes/${REMOTE}/${branch}`] : [];
      run("fetch", "--quiet", REMOTE, ...only);
    },
    pull: (branch) => {
      run("fetch", "--quiet", REMOTE, branch);
      return ok("merge", "--quiet", "--ff-only", "FETCH_HEAD");
    },
    fastForward: (commit) => void git("merge", "--quiet", "--ff-only", commit),
    merge: (commit, message) => ok("merge", "--no-ff", "-m", message, commit),
    // A merge that is already done makes no commit.
    mergeOpenly: (commit) => watch("merge", "--no-ff", "--no-edit", commit) === 0,
    publish: (...branches) => {
      run("push", "--set-upstream", REMOTE, ...branches);
    },
    pushCommit: (commit, branch) => {
      run("push", REMOTE, `${commit}:refs/heads/${branch}`);
    },
    pushTag: (tag) => {
      run("push", REMOTE, `refs/tags/${tag}`);
    },
    deleteRemoteBranch: (branch) => {
      run("push", REMOTE, "--delete", branch);
    },

    tags: (prefix) => lines(git("tag", "--list", `${prefix}*`)),
    tagCommit: (tag) => commitOf(`refs/tags/${tag}`),
    createTag: (tag, message, commit) =>
      void git("tag", "--annotate", "-m", message, tag, ...(commit ? [commit] : [])),

    readSetting: (key, scope) => {
      const where = scope ? [scope === "repo" ? "--local" : "--global"] : [];
      const { code, stdout } = ask("config", ...where, "--get", key);
      return code === 0 ? stdout.trim() : "";
    },
    saveSetting: (key, value) => void git("config", "--local", key, value),
    personalSetting: (key, value) => ["git", "config", "--global", key, value],

    hooksFolder: () => {
      const { code, stdout } = ask("rev-parse", "--path-format=absolute", "--git-path", "hooks");
      return code === 0 ? path.normalize(stdout.trim()) : null;
    },
    hasCommits: () => ok("rev-parse", "--verify", "-q", "HEAD"),
    isMerging: () => {
      const file = ask("rev-parse", "--git-path", "MERGE_HEAD").stdout.trim();
      return file !== "" && existsSync(path.resolve(folder, file));
    },
    tracks: (file) => {
      const { code, stdout } = ask("ls-files", "--", file);
      return code === 0 ? stdout.trim() !== "" : null;
    },
    ignores: (file) => ok("check-ignore", "-q", "--", file),
  };
}
