// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { parseGithubRemote } from "../mode/detect.js";
import type { CliContext, GhRunner, GithubRepo } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

/** Finds the GitHub repo of this checkout. */
export function openGithub(context: CliContext): GithubRepo {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  const remote = context.exec("git", ["remote", "get-url", "origin"], root);
  const parsed = remote.code === 0 ? parseGithubRemote(remote.stdout) : null;
  if (!parsed) {
    throw new CliError("This repo has no GitHub remote.");
  }
  return { context, root, config, ...parsed };
}

/** Runs gh and returns its output. */
export function gh(repo: GhRunner, args: string[], input?: string): string {
  const result = repo.context.exec("gh", args, repo.root, input);
  if (result.code !== 0) {
    const why = result.code === null ? "gh is not installed" : result.stderr.trim();
    throw new CliError(`gh ${args.slice(0, 2).join(" ")} failed: ${why}`);
  }
  return result.stdout.trim();
}

/** Calls the REST API. A body is sent as JSON. */
export function rest(repo: GithubRepo, method: string, path: string, body?: object): string {
  return gh(
    repo,
    ["api", "--method", method, path, ...(body ? ["--input", "-"] : [])],
    body && JSON.stringify(body),
  );
}

/** Reads every page of a REST list and checks its shape. */
export function restList<T>(repo: GithubRepo, path: string, item: z.ZodType<T>): T[] {
  const text = gh(repo, ["api", "--paginate", "--slurp", path]);
  return z.array(z.array(item)).parse(JSON.parse(text)).flat();
}

/** Sends one GraphQL request and checks the shape of its answer. */
export function graphql<T>(
  repo: GithubRepo,
  query: string,
  variables: object,
  shape: z.ZodType<T>,
): T {
  const text = gh(repo, ["api", "graphql", "--input", "-"], JSON.stringify({ query, variables }));
  return z.object({ data: shape }).parse(JSON.parse(text)).data;
}
