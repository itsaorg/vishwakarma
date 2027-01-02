// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { rmSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import type { Exec } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const created: string[] = [];

function trackTemp(): string {
  const dir = tempTree();
  created.push(dir);
  return dir;
}

afterEach(() => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

interface RecordedCall {
  args: string[];
  input: string | undefined;
  env: NodeJS.ProcessEnv | undefined;
}

const gqlProjects = (
  nodes: ({ number: number; title: string; url: string; closed: boolean } | null)[],
  hasNextPage = false,
  endCursor: string | null = null,
) => ({
  data: {
    repositoryOwner: {
      projectsV2: {
        pageInfo: { hasNextPage, endCursor },
        nodes,
      },
    },
  },
});

const repoEntry = (
  owner: string,
  name: string,
  extra: { private?: boolean; archived?: boolean; open_issues_count?: number } = {},
) => ({
  name,
  full_name: `${owner}/${name}`,
  html_url: `https://github.com/${owner}/${name}`,
  private: extra.private ?? false,
  archived: extra.archived ?? false,
  open_issues_count: extra.open_issues_count ?? 1,
  owner: { login: owner },
});

const itemEntry = (
  owner: string,
  repo: string,
  number: number,
  title: string,
  extra: {
    isPr?: boolean;
    draft?: boolean;
    labels?: string[];
    assignees?: string[];
    author?: string | null;
  } = {},
) => ({
  number,
  title,
  html_url: `https://github.com/${owner}/${repo}/${extra.isPr ? "pull" : "issues"}/${String(number)}`,
  user: extra.author === null ? null : { login: extra.author ?? "alice" },
  labels: (extra.labels ?? []).map((name) => ({ name })),
  assignees: (extra.assignees ?? []).map((login) => ({ login })),
  ...(extra.isPr ? { pull_request: {}, draft: extra.draft ?? false } : {}),
});

describe("gh:work:list", () => {
  it("lists organizations, projects, repos, open issues and open PRs in JSON and plain text", async () => {
    const calls: RecordedCall[] = [];
    const exec: Exec = (file, args, _cwd, input, _timeout, env) => {
      expect(file).toBe("gh");
      calls.push({ args, input, env });
      if (args[0] === "api" && args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[{ login: "acme" }]]), stderr: "" };
      }
      if (args[1] === "graphql") {
        const body = JSON.parse(input ?? "{}") as { variables: { login: string } };
        if (body.variables.login === "alice") {
          return {
            code: 0,
            stdout: JSON.stringify(
              gqlProjects([
                {
                  number: 1,
                  title: "Personal",
                  url: "https://github.com/users/alice/projects/1",
                  closed: false,
                },
              ]),
            ),
            stderr: "",
          };
        }
        return {
          code: 0,
          stdout: JSON.stringify(
            gqlProjects([
              {
                number: 2,
                title: "Roadmap",
                url: "https://github.com/orgs/acme/projects/2",
                closed: true,
              },
            ]),
          ),
          stderr: "",
        };
      }
      if (args.includes("user/repos?affiliation=owner&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([
            [
              repoEntry("alice", "notes", { private: true, open_issues_count: 0 }),
              repoEntry("alice", "old", { archived: true, open_issues_count: 5 }),
            ],
          ]),
          stderr: "",
        };
      }
      if (args.includes("orgs/acme/repos?per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[repoEntry("acme", "app", { open_issues_count: 2 })]]),
          stderr: "",
        };
      }
      if (args.includes("repos/acme/app/issues?state=open&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([
            [
              itemEntry("acme", "app", 10, "Add login", {
                labels: ["bug"],
                assignees: ["alice"],
              }),
              itemEntry("acme", "app", 11, "Fix login", {
                isPr: true,
                draft: true,
                labels: ["wip"],
                author: "bob",
              }),
            ],
          ]),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const jsonCtx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--json"], jsonCtx)).toBe(0);
    const data = JSON.parse(jsonCtx.out()) as Record<string, unknown>;
    expect(data).toEqual({
      ok: true,
      account: "alice",
      organizations: [{ login: "acme" }],
      projects: [
        {
          owner: "alice",
          number: 1,
          title: "Personal",
          url: "https://github.com/users/alice/projects/1",
          closed: false,
        },
        {
          owner: "acme",
          number: 2,
          title: "Roadmap",
          url: "https://github.com/orgs/acme/projects/2",
          closed: true,
        },
      ],
      repos: [
        {
          owner: "alice",
          name: "alice/notes",
          url: "https://github.com/alice/notes",
          private: true,
          archived: false,
        },
        {
          owner: "alice",
          name: "alice/old",
          url: "https://github.com/alice/old",
          private: false,
          archived: true,
        },
        {
          owner: "acme",
          name: "acme/app",
          url: "https://github.com/acme/app",
          private: false,
          archived: false,
        },
      ],
      issues: [
        {
          owner: "acme",
          repo: "acme/app",
          number: 10,
          title: "Add login",
          url: "https://github.com/acme/app/issues/10",
          author: "alice",
          labels: ["bug"],
          assignees: ["alice"],
        },
      ],
      pullRequests: [
        {
          owner: "acme",
          repo: "acme/app",
          number: 11,
          title: "Fix login",
          url: "https://github.com/acme/app/pull/11",
          author: "bob",
          labels: ["wip"],
          assignees: [],
          draft: true,
        },
      ],
      unreadable: [],
      warnings: [],
    });

    // Empty and archived repos never trigger an /issues request.
    expect(calls.some((call) => call.args.join(" ").includes("repos/alice/notes/issues"))).toBe(
      false,
    );
    expect(calls.some((call) => call.args.join(" ").includes("repos/alice/old/issues"))).toBe(
      false,
    );

    calls.length = 0;
    const textCtx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list"], textCtx)).toBe(0);
    expect(textCtx.out()).toBe(
      [
        "Account: alice",
        "Organizations (1): acme",
        "Projects (2):",
        "  alice#1 Personal (https://github.com/users/alice/projects/1)",
        "  acme#2 Roadmap [closed] (https://github.com/orgs/acme/projects/2)",
        "Repos (3):",
        "  alice/notes (private)",
        "  alice/old (public, archived)",
        "  acme/app (public)",
        "Open issues (1):",
        "  acme/app#10 Add login (bug)",
        "Open pull requests (1):",
        "  acme/app#11 Fix login (draft, wip)",
        "",
      ].join("\n"),
    );
  });

  it("never requests anything about an ignored organization or repo", async () => {
    const calls: RecordedCall[] = [];
    const exec: Exec = (file, args, _cwd, input) => {
      expect(file).toBe("gh");
      calls.push({ args, input, env: undefined });
      if (args[0] === "api" && args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[{ login: "Secret-Org" }, { login: "acme" }]]),
          stderr: "",
        };
      }
      if (args[1] === "graphql") {
        return { code: 0, stdout: JSON.stringify(gqlProjects([])), stderr: "" };
      }
      if (args.includes("user/repos?affiliation=owner&per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      if (args.includes("orgs/acme/repos?per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([
            [
              repoEntry("acme", "Secret-Repo", { open_issues_count: 9 }),
              repoEntry("acme", "app", { open_issues_count: 1 }),
            ],
          ]),
          stderr: "",
        };
      }
      if (args.includes("repos/acme/app/issues?state=open&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[itemEntry("acme", "app", 1, "Visible")]]),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const ctx = fakeContext({ cwd: trackTemp(), exec });
    const code = await runCli(
      ["gh:work:list", "--ignore", "secret-org", "--ignore", "acme/secret-repo", "--json"],
      ctx,
    );
    expect(code).toBe(0);

    // Inspect EVERY single call of `gh`, including GraphQL stdin payloads.
    for (const call of calls) {
      const combined = `${call.args.join(" ")}\n${call.input ?? ""}`.toLowerCase();
      expect(combined).not.toContain("secret-org");
      expect(combined).not.toContain("secret-repo");
    }
    // Must never use `user/repos` without `affiliation=owner` or global search endpoints.
    for (const call of calls) {
      const joined = call.args.join(" ");
      expect(joined).not.toMatch(/search\/issues|user\/issues/);
      if (joined.includes("user/repos")) {
        expect(joined).toContain("affiliation=owner");
      }
    }

    const data = JSON.parse(ctx.out()) as {
      organizations: { login: string }[];
      repos: { name: string }[];
      issues: { repo: string }[];
      unreadable: unknown[];
    };
    expect(data.organizations).toEqual([{ login: "acme" }]);
    expect(data.repos.map(({ name }) => name)).toEqual(["acme/app"]);
    expect(data.issues.map(({ repo }) => repo)).toEqual(["acme/app"]);
    expect(data.unreadable).toEqual([]);
  });

  it("can ignore the signed-in account itself without requesting its projects or repos", async () => {
    const calls: RecordedCall[] = [];
    const exec: Exec = (_file, args, _cwd, input) => {
      calls.push({ args, input, env: undefined });
      if (args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[{ login: "acme" }]]), stderr: "" };
      }
      if (args[1] === "graphql") {
        const body = JSON.parse(input ?? "{}") as { variables: { login: string } };
        expect(body.variables.login).toBe("acme");
        return { code: 0, stdout: JSON.stringify(gqlProjects([])), stderr: "" };
      }
      if (args.includes("orgs/acme/repos?per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const ctx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--ignore", "ALICE", "--json"], ctx)).toBe(0);
    expect(calls.some((call) => call.args.join(" ").includes("user/repos"))).toBe(false);
    expect(
      calls.some(
        (call) =>
          call.args[1] === "graphql" && (call.input ?? "").toLowerCase().includes('"alice"'),
      ),
    ).toBe(false);
  });

  it("rejects invalid --ignore values", async () => {
    const exec: Exec = () => {
      throw new Error("gh should not be called");
    };
    const ctx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--ignore", "bad/owner/repo", "--json"], ctx)).toBe(1);
    expect(JSON.parse(ctx.out())).toMatchObject({
      ok: false,
      error: { message: '"bad/owner/repo" is not a GitHub owner or owner/repo.' },
    });
  });

  it("reads REST and GraphQL lists across multiple pages", async () => {
    const gqlCursors: (string | null)[] = [];
    const exec: Exec = (_file, args, _cwd, input) => {
      if (args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        expect(args).toContain("--paginate");
        expect(args).toContain("--slurp");
        return {
          code: 0,
          stdout: JSON.stringify([[{ login: "org-b" }], [{ login: "org-a" }]]),
          stderr: "",
        };
      }
      if (args[1] === "graphql") {
        const body = JSON.parse(input ?? "{}") as {
          variables: { login: string; after: string | null };
        };
        if (body.variables.login === "org-a") {
          gqlCursors.push(body.variables.after);
          if (body.variables.after === null) {
            return {
              code: 0,
              stdout: JSON.stringify(
                gqlProjects(
                  [
                    {
                      number: 1,
                      title: "Page 1",
                      url: "https://github.com/orgs/org-a/projects/1",
                      closed: false,
                    },
                    null,
                  ],
                  true,
                  "cursor-1",
                ),
              ),
              stderr: "",
            };
          }
          if (body.variables.after === "cursor-1") {
            return {
              code: 0,
              stdout: JSON.stringify(
                gqlProjects(
                  [
                    {
                      number: 2,
                      title: "Page 2",
                      url: "https://github.com/orgs/org-a/projects/2",
                      closed: false,
                    },
                  ],
                  false,
                  null,
                ),
              ),
              stderr: "",
            };
          }
        }
        return { code: 0, stdout: JSON.stringify(gqlProjects([])), stderr: "" };
      }
      if (args.includes("user/repos?affiliation=owner&per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      if (args.includes("orgs/org-a/repos?per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([
            [repoEntry("org-a", "r1", { open_issues_count: 2 })],
            [repoEntry("org-a", "r2", { open_issues_count: 0 })],
          ]),
          stderr: "",
        };
      }
      if (args.includes("orgs/org-b/repos?per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      if (args.includes("repos/org-a/r1/issues?state=open&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([
            [itemEntry("org-a", "r1", 1, "Issue 1")],
            [itemEntry("org-a", "r1", 2, "PR 2", { isPr: true })],
          ]),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const ctx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--json"], ctx)).toBe(0);
    expect(gqlCursors).toEqual([null, "cursor-1"]);
    const data = JSON.parse(ctx.out()) as {
      organizations: { login: string }[];
      projects: { title: string }[];
      repos: { name: string }[];
      issues: { number: number }[];
      pullRequests: { number: number }[];
      unreadable: unknown[];
    };
    expect(data.organizations.map(({ login }) => login)).toEqual(["org-a", "org-b"]);
    expect(data.projects.map(({ title }) => title)).toEqual(["Page 1", "Page 2"]);
    expect(data.repos.map(({ name }) => name)).toEqual(["org-a/r1", "org-a/r2"]);
    expect(data.issues.map(({ number }) => number)).toEqual([1]);
    expect(data.pullRequests.map(({ number }) => number)).toEqual([2]);
    expect(data.unreadable).toEqual([]);
  });

  it("reports unreadable organizations, projects, repos and issues and keeps going", async () => {
    const exec: Exec = (_file, args, _cwd, input) => {
      if (args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[{ login: "blocked-org" }, { login: "partial-org" }]]),
          stderr: "",
        };
      }
      if (args[1] === "graphql") {
        const body = JSON.parse(input ?? "{}") as {
          variables: { login: string; after: string | null };
        };
        if (body.variables.login === "alice") {
          return {
            code: 0,
            stdout: JSON.stringify({
              data: { repositoryOwner: null },
              errors: [{ message: "missing read:project scope" }],
            }),
            stderr: "",
          };
        }
        if (body.variables.login === "blocked-org") {
          return { code: 1, stdout: "", stderr: "SAML enforcement enabled" };
        }
        if (body.variables.login === "partial-org" && body.variables.after === null) {
          return {
            code: 0,
            stdout: JSON.stringify(
              gqlProjects(
                [
                  {
                    number: 9,
                    title: "Kept page 1",
                    url: "https://github.com/orgs/partial-org/projects/9",
                    closed: false,
                  },
                ],
                true,
                "next",
              ),
            ),
            stderr: "",
          };
        }
        return { code: 1, stdout: "", stderr: "rate limit hit" };
      }
      if (args.includes("user/repos?affiliation=owner&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[repoEntry("alice", "ok"), repoEntry("alice", "denied")]]),
          stderr: "",
        };
      }
      if (args.includes("orgs/blocked-org/repos?per_page=100")) {
        return { code: 1, stdout: "", stderr: "HTTP 403: SAML" };
      }
      if (args.includes("orgs/partial-org/repos?per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      if (args.includes("repos/alice/ok/issues?state=open&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[itemEntry("alice", "ok", 7, "Still readable")]]),
          stderr: "",
        };
      }
      if (args.includes("repos/alice/denied/issues?state=open&per_page=100")) {
        return { code: 1, stdout: "", stderr: "HTTP 403: Forbidden" };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const ctx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--json"], ctx)).toBe(0);
    const data = JSON.parse(ctx.out()) as {
      projects: { title: string }[];
      issues: { number: number }[];
      unreadable: { what: string; target: string; reason: string }[];
      warnings: string[];
    };
    expect(data.projects.map(({ title }) => title)).toEqual(["Kept page 1"]);
    expect(data.issues.map(({ number }) => number)).toEqual([7]);
    expect(data.unreadable).toEqual([
      { what: "projects", target: "alice", reason: "missing read:project scope" },
      {
        what: "issues",
        target: "alice/denied",
        reason: "gh api --paginate failed: HTTP 403: Forbidden",
      },
      { what: "projects", target: "blocked-org", reason: "SAML enforcement enabled" },
      { what: "repos", target: "blocked-org", reason: "gh api --paginate failed: HTTP 403: SAML" },
      { what: "projects", target: "partial-org", reason: "rate limit hit" },
    ]);
    expect(data.warnings).toHaveLength(5);
    expect(ctx.err()).toContain("Warning: Could not read projects of alice: missing read:project");
  });

  it("keeps going when organizations cannot be read", async () => {
    const exec: Exec = (_file, args) => {
      if (args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        return { code: 1, stdout: "", stderr: "HTTP 403: needs read:org" };
      }
      if (args[1] === "graphql") {
        return { code: 0, stdout: JSON.stringify(gqlProjects([])), stderr: "" };
      }
      if (args.includes("user/repos?affiliation=owner&per_page=100")) {
        return {
          code: 0,
          stdout: JSON.stringify([[repoEntry("alice", "solo", { open_issues_count: 0 })]]),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const ctx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--json"], ctx)).toBe(0);
    const data = JSON.parse(ctx.out()) as {
      organizations: unknown[];
      repos: { name: string }[];
      unreadable: { what: string; target: string; reason: string }[];
    };
    expect(data.organizations).toEqual([]);
    expect(data.repos.map(({ name }) => name)).toEqual(["alice/solo"]);
    expect(data.unreadable).toEqual([
      {
        what: "organizations",
        target: "alice",
        reason: "gh api --paginate failed: HTTP 403: needs read:org",
      },
    ]);
  });

  it("works with --account without leaking the token", async () => {
    const token = "gho_secretWorkTokenForTestOnly9999";
    const seenTokens: (string | undefined)[] = [];
    const exec: Exec = (_file, args, _cwd, _input, _timeout, env) => {
      if (args[0] === "auth" && args[1] === "token") {
        expect(args).toEqual(["auth", "token", "--hostname", "github.com", "--user", "work"]);
        return { code: 0, stdout: `${token}\n`, stderr: "" };
      }
      seenTokens.push(env?.GH_TOKEN);
      if (args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "work" }), stderr: "" };
      }
      if (args.includes("user/orgs?per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      if (args[1] === "graphql") {
        return { code: 1, stdout: "", stderr: `bad token ${token}` };
      }
      if (args.includes("user/repos?affiliation=owner&per_page=100")) {
        return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
      }
      return { code: 1, stdout: "", stderr: `unexpected: ${args.join(" ")}` };
    };

    const ctx = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:work:list", "--account", "work", "--json"], ctx)).toBe(0);
    expect(seenTokens.every((value) => value === token)).toBe(true);
    expect(ctx.out()).not.toContain(token);
    expect(ctx.err()).not.toContain(token);
    expect(ctx.out()).toContain("[hidden]");
  });

  it("prints empty sections and fails when user cannot be resolved", async () => {
    const emptyExec: Exec = (_file, args) => {
      if (args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "alice" }), stderr: "" };
      }
      if (args[1] === "graphql") {
        return { code: 0, stdout: JSON.stringify(gqlProjects([])), stderr: "" };
      }
      return { code: 0, stdout: JSON.stringify([[]]), stderr: "" };
    };
    const emptyCtx = fakeContext({ cwd: trackTemp(), exec: emptyExec });
    expect(await runCli(["gh:work:list"], emptyCtx)).toBe(0);
    expect(emptyCtx.out()).toBe(
      [
        "Account: alice",
        "Organizations: none",
        "Projects: none",
        "Repos: none",
        "Open issues: none",
        "Open pull requests: none",
        "",
      ].join("\n"),
    );

    const failExec: Exec = () => ({ code: 1, stdout: "", stderr: "not logged in" });
    const failCtx = fakeContext({ cwd: trackTemp(), exec: failExec });
    expect(await runCli(["gh:work:list", "--json"], failCtx)).toBe(1);
    expect(JSON.parse(failCtx.out())).toMatchObject({ ok: false });
  });
});
