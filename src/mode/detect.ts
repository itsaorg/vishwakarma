// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { accountKind } from "../github/account.js";
import type { VkConfig, Exec, ModeResult } from "../types/index.js";
import { createGit } from "../vcs/git.js";

/**
 * Reads the owner and repo from a GitHub remote. Returns null for any other host.
 * Host aliases such as `git@github.com-work:owner/repo` count as GitHub.
 */
export function parseGithubRemote(url: string): { owner: string; repo: string } | null {
  const match =
    /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?(?:[^@/]+@)?(?:ssh\.)?github\.com(?:-[\w.-]+)?(?::\d+\/|[:/]))([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
      url.trim(),
    );
  return match?.[1] && match[2] ? { owner: match[1], repo: match[2] } : null;
}

/** Works out whether a repo is local only, personal or in an organization. */
export function detectMode(root: string, config: VkConfig | null, exec: Exec): ModeResult {
  const url = createGit({ exec, run: () => null }, root).remoteUrl();
  const remote = url === null ? null : parseGithubRemote(url);
  const owner = config?.github.owner ?? remote?.owner ?? null;
  const repo = remote?.repo ?? null;

  const wanted = config?.github.mode ?? "auto";
  if (wanted !== "auto") {
    return { mode: wanted, basis: "config", owner, repo, warnings: [] };
  }
  if (!remote || !owner) {
    return { mode: "local-only", basis: "no-github-remote", owner, repo, warnings: [] };
  }

  const kind = accountKind(owner, exec, root);
  if (kind === "organization" || kind === "user") {
    return {
      mode: kind === "user" ? "personal" : "organization",
      basis: "remote",
      owner,
      repo,
      warnings: [],
    };
  }
  const reason = kind === "no-gh" ? "the gh CLI is not installed" : "gh could not reach GitHub";
  return {
    mode: "unknown",
    basis: "remote",
    owner,
    repo,
    warnings: [
      `Could not tell whether ${owner} is a user or an organization, because ${reason}. Set github.mode in vk.json to skip this check.`,
    ],
  };
}
