// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type {
  CliContext,
  GhRunner,
  GithubAccount,
  GithubWork,
  GithubWorkFailure,
  GithubWorkItem,
  GithubWorkOrg,
  GithubWorkProject,
  GithubWorkRepo,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { GITHUB_HOST, withGithubAccount } from "./account.js";
import { resolveLogin, restList } from "./client.js";

const PAGE = 100;
const IGNORE_PATTERN = /^[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\/[\w.-]+)?$/i;

const PROJECTS_QUERY = `query($login: String!, $after: String) {
  repositoryOwner(login: $login) {
    ... on ProjectV2Owner {
      projectsV2(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { number title url closed }
      }
    }
  }
}`;

const orgSchema = z.object({ login: z.string() });
const repoSchema = z.object({
  name: z.string(),
  full_name: z.string().optional(),
  html_url: z.string(),
  private: z.boolean(),
  archived: z.boolean().default(false),
  open_issues_count: z.number().optional(),
  owner: z.object({ login: z.string() }).optional(),
});
const issueSchema = z.object({
  number: z.int(),
  title: z.string(),
  html_url: z.string(),
  user: z.object({ login: z.string() }).nullable().optional(),
  labels: z.array(z.object({ name: z.string() })).default([]),
  assignees: z.array(z.object({ login: z.string() })).default([]),
  draft: z.boolean().optional(),
  pull_request: z.unknown().optional(),
});
const projectsResponseSchema = z.object({
  data: z
    .object({
      repositoryOwner: z
        .object({
          projectsV2: z
            .object({
              pageInfo: z.object({
                hasNextPage: z.boolean(),
                endCursor: z.string().nullable(),
              }),
              nodes: z.array(
                z
                  .object({
                    number: z.int(),
                    title: z.string(),
                    url: z.string(),
                    closed: z.boolean().default(false),
                  })
                  .nullable(),
              ),
            })
            .nullish(),
        })
        .nullish(),
    })
    .nullish(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const byText = (a: string, b: string): number => a.toLowerCase().localeCompare(b.toLowerCase());

function parseIgnores(entries: string[]): {
  owners: Set<string>;
  repos: Set<string>;
} {
  const owners = new Set<string>();
  const repos = new Set<string>();
  for (const entry of entries) {
    if (!IGNORE_PATTERN.test(entry)) {
      throw new CliError(`"${entry}" is not a GitHub owner or owner/repo.`);
    }
    const lower = entry.toLowerCase();
    if (lower.includes("/")) {
      repos.add(lower);
    } else {
      owners.add(lower);
    }
  }
  return { owners, repos };
}

/** Reads every page of an owner's Projects v2, returning what was read and any failure reason. */
function readProjects(
  runner: GhRunner,
  owner: string,
): { projects: GithubWorkProject[]; error: string | null } {
  const projects: GithubWorkProject[] = [];
  const seen = new Set<string>();
  let after: string | null = null;

  for (;;) {
    const input = JSON.stringify({ query: PROJECTS_QUERY, variables: { login: owner, after } });
    const result = runner.context.exec(
      "gh",
      ["api", "graphql", "--input", "-"],
      runner.root,
      input,
    );
    if (result.code === null) {
      return { projects, error: "gh is not installed." };
    }
    let parsed: z.infer<typeof projectsResponseSchema> | null = null;
    if (result.stdout.trim()) {
      try {
        const checked = projectsResponseSchema.safeParse(JSON.parse(result.stdout));
        parsed = checked.success ? checked.data : null;
      } catch {
        parsed = null;
      }
    }
    const gqlError = parsed?.errors?.map(({ message }) => message).join("; ") || "";
    if (result.code !== 0) {
      return {
        projects,
        error: gqlError || result.stderr.trim() || "gh api graphql failed.",
      };
    }
    if (!parsed) {
      return { projects, error: "Unexpected GraphQL response for projects." };
    }
    const connection = parsed.data?.repositoryOwner?.projectsV2;
    if (!connection) {
      return { projects, error: gqlError || null };
    }
    for (const node of connection.nodes) {
      if (node) {
        projects.push({ owner, ...node });
      }
    }
    if (gqlError) {
      return { projects, error: gqlError };
    }
    const { hasNextPage, endCursor } = connection.pageInfo;
    if (!hasNextPage || !endCursor || seen.has(endCursor)) {
      return { projects, error: null };
    }
    seen.add(endCursor);
    after = endCursor;
  }
}

/** The names of the organizations of the signed-in account. Nothing else about them is asked for. */
const readOrganizations = (runner: GhRunner): GithubWorkOrg[] =>
  restList(runner, `user/orgs?per_page=${String(PAGE)}`, orgSchema).sort((a, b) =>
    byText(a.login, b.login),
  );

/** The names of the organizations of each account on github.com, or null where nobody could read them. */
export function listOrganizations(
  context: CliContext,
  accounts: GithubAccount[],
): { accounts: (GithubAccount & { organizations: string[] | null })[]; warnings: string[] } {
  const warnings: string[] = [];
  const named = accounts.map((account) => {
    const { host, login, state } = account;
    try {
      if (host !== GITHUB_HOST || state !== "success") {
        throw new CliError(`this sign-in to ${host} does not work here.`);
      }
      const runner = { context: withGithubAccount(context, login), root: context.cwd };
      return { ...account, organizations: readOrganizations(runner).map((org) => org.login) };
    } catch (error) {
      warnings.push(`Could not read the organizations of ${login}: ${reasonOf(error)}`);
      return { ...account, organizations: null };
    }
  });
  return { accounts: named, warnings };
}

/**
 * Lists organizations, projects, repos, open issues and open pull requests of the signed-in
 * account. Ignored owners and repos are skipped before any request about them is sent to GitHub.
 */
export function listGithubWork(context: CliContext, ignore: string[] = []): GithubWork {
  const ignored = parseIgnores(ignore);
  const isOwnerIgnored = (login: string): boolean => ignored.owners.has(login.toLowerCase());
  const isRepoIgnored = (owner: string, name: string): boolean =>
    isOwnerIgnored(owner) || ignored.repos.has(`${owner}/${name}`.toLowerCase());

  const root = findRepoRoot(context.cwd);
  const runner: GhRunner = { context, root };
  const account = resolveLogin(context, "@me");

  const organizations: GithubWorkOrg[] = [];
  const projects: GithubWorkProject[] = [];
  const repos: GithubWorkRepo[] = [];
  const issues: GithubWorkItem[] = [];
  const pullRequests: GithubWorkItem[] = [];
  const unreadable: GithubWorkFailure[] = [];

  try {
    organizations.push(...readOrganizations(runner).filter(({ login }) => !isOwnerIgnored(login)));
  } catch (error) {
    unreadable.push({ what: "organizations", target: account, reason: reasonOf(error) });
  }

  const owners = [account, ...organizations.map(({ login }) => login)].filter(
    (login) => !isOwnerIgnored(login),
  );

  for (const owner of owners) {
    const foundProjects = readProjects(runner, owner);
    projects.push(...foundProjects.projects);
    if (foundProjects.error) {
      unreadable.push({ what: "projects", target: owner, reason: foundProjects.error });
    }

    const isSelf = owner.toLowerCase() === account.toLowerCase();
    // `affiliation=owner` avoids listing repos from ignored organizations or collaborators.
    const repoPath = isSelf
      ? `user/repos?affiliation=owner&per_page=${String(PAGE)}`
      : `orgs/${encodeURIComponent(owner)}/repos?per_page=${String(PAGE)}`;

    let ownerRepos: z.infer<typeof repoSchema>[];
    try {
      ownerRepos = restList(runner, repoPath, repoSchema);
    } catch (error) {
      unreadable.push({ what: "repos", target: owner, reason: reasonOf(error) });
      continue;
    }

    for (const repo of ownerRepos) {
      const repoOwner = repo.owner?.login ?? owner;
      if (isRepoIgnored(repoOwner, repo.name)) {
        continue;
      }
      const fullName = repo.full_name ?? `${repoOwner}/${repo.name}`;
      repos.push({
        owner: repoOwner,
        name: fullName,
        url: repo.html_url,
        private: repo.private,
        archived: repo.archived,
      });

      if (repo.archived || repo.open_issues_count === 0) {
        continue;
      }

      const itemsPath = `repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repo.name)}/issues?state=open&per_page=${String(PAGE)}`;
      let openItems: z.infer<typeof issueSchema>[];
      try {
        openItems = restList(runner, itemsPath, issueSchema);
      } catch (error) {
        unreadable.push({ what: "issues", target: fullName, reason: reasonOf(error) });
        continue;
      }

      for (const item of openItems) {
        const entry: GithubWorkItem = {
          owner: repoOwner,
          repo: fullName,
          number: item.number,
          title: item.title,
          url: item.html_url,
          author: item.user?.login ?? null,
          labels: item.labels.map(({ name }) => name),
          assignees: item.assignees.map(({ login }) => login),
        };
        if (item.pull_request !== undefined) {
          pullRequests.push({ ...entry, draft: item.draft ?? false });
        } else {
          issues.push(entry);
        }
      }
    }
  }

  return { account, organizations, projects, repos, issues, pullRequests, unreadable };
}
