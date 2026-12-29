// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { GithubRepo } from "../types/index.js";
import { rest, restList } from "./client.js";

/** The name of the ruleset `vk` manages. Others are left alone. */
export const RULESET = "vk branch guard";
const WORKFLOW = ".github/workflows/branch-guard.yml";

const repoSchema = z.object({ name: z.string(), private: z.boolean(), archived: z.boolean() });
const rulesetSchema = z.object({ id: z.int(), name: z.string(), enforcement: z.string() });

/** The GitHub plan, or null when this account may not see it. */
export function readPlan(repo: GithubRepo): string | null {
  const text = rest(repo, "GET", `users/${repo.owner}`);
  const { type } = z.object({ type: z.string() }).parse(JSON.parse(text));
  const url = type === "Organization" ? `orgs/${repo.owner}` : "user";
  const { login, plan } = z
    .object({ login: z.string(), plan: z.object({ name: z.string() }).optional() })
    .parse(JSON.parse(rest(repo, "GET", url)));
  return login.toLowerCase() === repo.owner.toLowerCase() ? (plan?.name ?? null) : null;
}

/** Reads the rulesets of a repo. GitHub refuses that for a private repo on the Free plan. */
function readRulesets(repo: GithubRepo, name: string) {
  try {
    return restList(repo, `repos/${repo.owner}/${name}/rulesets?per_page=100`, rulesetSchema);
  } catch {
    return null;
  }
}

/** Whether classic branch protection covers any branch. Private repos on Free refuse the question. */
function hasProtection(repo: GithubRepo, name: string): boolean {
  try {
    const url = `repos/${repo.owner}/${name}/branches?protected=true&per_page=100`;
    return restList(repo, url, z.object({ name: z.string() })).length > 0;
  } catch {
    return false;
  }
}

/** Says for each repo how its branches are guarded, and how they could be. */
export function auditOwner(repo: GithubRepo) {
  const plan = readPlan(repo);
  const repos = restList(repo, `users/${repo.owner}/repos?per_page=100`, repoSchema);
  const seen = new Set(repos.map(({ name }) => name));
  // The user list leaves out private repos, which the organization list has.
  try {
    const all = restList(repo, `orgs/${repo.owner}/repos?per_page=100`, repoSchema);
    repos.push(...all.filter(({ name }) => !seen.has(name)));
  } catch {
    // A personal account has no such list.
  }
  return {
    plan,
    repos: repos
      .filter(({ archived }) => !archived)
      .map(({ name, private: isPrivate }) => {
        const rulesets = readRulesets(repo, name);
        const enforced = !(isPrivate && plan === "free");
        return {
          name,
          private: isPrivate,
          guarded:
            enforced &&
            (!!rulesets?.some(({ enforcement }) => enforcement === "active") ||
              hasProtection(repo, name)),
          use: enforced ? ("ruleset" as const) : ("workflow" as const),
        };
      }),
  };
}

/** Pull requests with merge commits only, and no deletes or force pushes. */
export function rulesetBody(branches: string[]): object {
  return {
    name: RULESET,
    target: "branch",
    enforcement: "active",
    conditions: {
      ref_name: { include: branches.map((branch) => `refs/heads/${branch}`), exclude: [] },
    },
    rules: [
      { type: "deletion" },
      { type: "non_fast_forward" },
      {
        type: "pull_request",
        parameters: {
          required_approving_review_count: 0,
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: false,
          allowed_merge_methods: ["merge"],
        },
      },
    ],
  };
}

/** A check for private repos on the Free plan. It reports a direct push, but cannot stop it. */
const workflow = (branches: string[]): string => `# Written by vk gh:org:ruleset.
name: branch guard
on:
  push:
    branches: [${branches.map((branch) => JSON.stringify(branch)).join(", ")}]
permissions:
  contents: read
  pull-requests: read
jobs:
  guard:
    runs-on: ubuntu-latest
    steps:
      - name: Fail when the commit did not come from a pull request
        env:
          GH_TOKEN: \${{ github.token }}
          MESSAGE: \${{ github.event.head_commit.message }}
        run: |
          case "$MESSAGE" in "Merge tag '"*) exit 0 ;; esac
          count="$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/pulls" --jq length)"
          if [ "$count" -eq 0 ]; then
            echo "::error::$GITHUB_SHA was pushed to $GITHUB_REF_NAME without a pull request."
            exit 1
          fi
`;

/** Guards this repo with a ruleset, or with a workflow where rulesets are not enforced. */
export function planGuard(repo: GithubRepo) {
  const url = `repos/${repo.owner}/${repo.repo}`;
  const { private: isPrivate } = repoSchema.parse(JSON.parse(rest(repo, "GET", url)));
  const { main = "main", develop = "develop" } = repo.config?.gitFlow.branches ?? {};
  const branches = [main, develop];
  if (isPrivate && readPlan(repo) === "free") {
    const file = path.join(repo.root, WORKFLOW);
    const text = workflow(branches);
    const current = existsSync(file) ? readFileSync(file, "utf8") : null;
    if (current !== null && !current.startsWith("# Written by vk")) {
      throw new CliError(`${file} was written by hand and is kept.`, ExitCode.blocked);
    }
    return {
      kind: "workflow" as const,
      target: file,
      apply: (): void => {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, text);
      },
    };
  }
  const current = readRulesets(repo, repo.repo)?.find(({ name }) => name === RULESET);
  return {
    kind: "ruleset" as const,
    target: `${repo.owner}/${repo.repo}`,
    apply: (): void => {
      const [method, end] = current
        ? (["PUT", `/${String(current.id)}`] as const)
        : (["POST", ""] as const);
      rest(repo, method, `${url}/rulesets${end}`, rulesetBody(branches));
    },
  };
}
