// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { parseGithubRemote } from "../mode/detect.js";
import type { CliContext, GhRunner, GithubRepo } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { createGit } from "../vcs/git.js";

/** Finds the GitHub repo of this checkout. */
export function openGithub(context: CliContext): GithubRepo {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  const url = createGit(context, root).remoteUrl();
  const parsed = url === null ? null : parseGithubRemote(url);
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

/** Checks a login. `@me` becomes the account that is signed in. */
export function resolveLogin(context: CliContext, login: string): string {
  if (login === "@me") {
    const found = gh({ context, root: findRepoRoot(context.cwd) }, ["api", "user"]);
    return z.object({ login: z.string() }).parse(JSON.parse(found)).login;
  }
  if (!/^[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\[bot\])?$/i.test(login)) {
    throw new CliError(`"${login}" is not a login on GitHub. For yourself, use @me.`);
  }
  return login;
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
