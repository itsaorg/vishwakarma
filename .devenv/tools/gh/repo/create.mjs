#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Creates the GitHub repo named in `package.json`, then pushes `main` and `develop`.
 *
 * HOW TO RUN:
 *   npm run gh:repo:create -- --public --dry-run
 *   npm run gh:repo:create -- --public --yes
 *
 * @module gh-repo-create
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  boxBanner,
  boxDone,
  forwardedArgs,
  hasYesFlag,
  logError,
  logGo,
  logInfo,
  logOk,
  logSkip,
  parseGithubOwnerRepo,
  repoRoot,
  run,
} from "../../../lib/tool-lib.mjs";
import { gh } from "../lib/client.mjs";

/**
 * Plans the repo from its manifest and flags.
 *
 * @param {{ description?: string, repository?: { url?: string } }} pkg - Parsed `package.json`.
 * @param {string[]} args - CLI arguments.
 * @returns {{ repo: string, visibility: "public" | "private", description: string, remote: string }} Plan.
 */
export function planRepo(pkg, args) {
  const isPublic = args.includes("--public");
  if (isPublic === args.includes("--private")) {
    throw new Error("Pass exactly one of --public or --private.");
  }
  const repo = parseGithubOwnerRepo(String(pkg.repository?.url ?? "").replace(/^git\+/, ""));
  if (!repo) {
    throw new Error("package.json repository.url must be a GitHub URL.");
  }
  return {
    repo,
    visibility: isPublic ? "public" : "private",
    description: pkg.description ?? "",
    remote: `git@github.com:${repo}.git`,
  };
}

/**
 * Tells whether a repo exists and is visible to the signed-in account.
 *
 * @param {string} repo - `owner/name`.
 * @returns {boolean} True when it exists.
 */
function repoExists(repo) {
  try {
    gh(["api", `repos/${repo}`, "--jq", ".full_name"]);
    return true;
  } catch (error) {
    if (String(error).includes("HTTP 404")) {
      return false;
    }
    throw error;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("🏗️ create repo");
  try {
    const args = forwardedArgs();
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    const plan = planRepo(pkg, args);
    const exists = repoExists(plan.repo);
    const remotes = run("git remote", { inherit: false }).split(/\s+/);

    logInfo(`${exists ? "Reuse" : "Create"} ${plan.visibility} repo ${plan.repo}`);
    logInfo("Allow merge commits only, then push main and develop.");
    if (args.includes("--dry-run") || !hasYesFlag()) {
      logSkip("Nothing was changed. Pass --yes without --dry-run to apply.");
      process.exit(0);
    }
    if (!exists) {
      gh(["repo", "create", plan.repo, `--${plan.visibility}`, "--description", plan.description]);
      logOk(`Created https://github.com/${plan.repo}`);
    }
    if (!remotes.includes("origin")) {
      run(`git remote add origin ${plan.remote}`);
    }
    logGo("git push -u origin main develop");
    run("git push -u origin main develop");
    const settings = [
      "default_branch=main",
      "allow_merge_commit=true",
      "allow_squash_merge=false",
      "allow_rebase_merge=false",
    ];
    gh([
      "api",
      "--method",
      "PATCH",
      `repos/${plan.repo}`,
      ...settings.flatMap((setting) => ["-F", setting]),
    ]);
    logOk("Merge commits only.");
    boxDone("create repo");
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
