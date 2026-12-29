// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { DevenvConfig, Exec, ModeResult } from "../types/index.js";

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
export function detectMode(root: string, config: DevenvConfig | null, exec: Exec): ModeResult {
  const origin = exec("git", ["remote", "get-url", "origin"], root);
  const remote = origin.code === 0 ? parseGithubRemote(origin.stdout) : null;
  const owner = config?.github.owner ?? remote?.owner ?? null;
  const repo = remote?.repo ?? null;

  const wanted = config?.github.mode ?? "auto";
  if (wanted !== "auto") {
    return { mode: wanted, basis: "config", owner, repo, warnings: [] };
  }
  if (!remote || !owner) {
    return { mode: "local-only", basis: "no-github-remote", owner, repo, warnings: [] };
  }

  const type = exec("gh", ["api", `users/${owner}`, "--jq", ".type"], root);
  const answer = type.code === 0 ? type.stdout.trim() : "";
  if (answer === "Organization" || answer === "User") {
    return {
      mode: answer === "User" ? "personal" : "organization",
      basis: "remote",
      owner,
      repo,
      warnings: [],
    };
  }
  const reason = type.code === null ? "the gh CLI is not installed" : "gh could not reach GitHub";
  return {
    mode: "unknown",
    basis: "remote",
    owner,
    repo,
    warnings: [
      `Could not tell whether ${owner} is a user or an organization, because ${reason}. Set github.mode in devenv.json to skip this check.`,
    ],
  };
}
