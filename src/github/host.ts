// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";
import type { CodeHost } from "../code-host/code-host.js";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, ExecResult, GithubRepo, Milestone, PullDraft } from "../types/index.js";
import { gh, openGithub, resolveLogin, rest, restList } from "./client.js";
import { PULL_FIELDS, readPullAnswer } from "./pull.js";
import { readRunAnswer, RUN_FIELDS } from "./run.js";

const issueSchema = z.object({
  number: z.int(),
  title: z.string(),
  state: z.enum(["OPEN", "CLOSED"]),
  assignees: z.array(z.object({ login: z.string() })),
});
const hostedSchema = z.object({
  number: z.int(),
  title: z.string(),
  url: z.string(),
  id: z.string(),
});
const outcomeSchema = z.object({
  url: z.string(),
  state: z.enum(["OPEN", "MERGED", "CLOSED"]),
  headRefOid: z.string(),
  mergeCommit: z.object({ oid: z.string() }).nullable(),
});
const milestoneSchema = z
  .object({
    number: z.int(),
    title: z.string(),
    description: z.string().nullish(),
    due_on: z.string().nullish(),
    html_url: z.string().default(""),
  })
  .transform(({ number, title, description, due_on: due, html_url: url }): Milestone => ({
    number,
    title,
    description: description ?? null,
    due: due?.slice(0, 10) ?? null,
    url,
  }));
const nameSchema = z.object({ name: z.string() });

/** The address that `gh` prints last, below its notes. */
const lastLine = (text: string): string => text.split("\n").at(-1)?.trim() ?? "";
const fieldsOf = (shape: object): string => Object.keys(shape).join(",");
const many = (flag: string, values: string[] = []): string[] =>
  values.flatMap((value) => [flag, value]);

/** GitHub as the host of a repo. It asks the `gh` CLI, which holds the sign-in. */
export function createGithubHost(repo: GithubRepo): CodeHost {
  const { context, root, owner } = repo;
  const name = `${owner}/${repo.repo}`;
  const base = `repos/${name}`;
  const ask = (...args: string[]): ExecResult => context.exec("gh", args, root);
  const json = (...args: string[]): unknown => JSON.parse(gh(repo, args));
  const hosted = ["--json", fieldsOf(hostedSchema.shape)];

  return {
    owner,
    repo: repo.repo,
    name,
    login: (text) => resolveLogin(context, text),

    readIssue: (number) => {
      const answer = json("issue", "view", String(number), "--json", fieldsOf(issueSchema.shape));
      const found = issueSchema.parse(answer);
      return { ...found, assignees: found.assignees.map(({ login }) => login) };
    },
    hostedIssue: (number) => hostedSchema.parse(json("issue", "view", String(number), ...hosted)),
    hostedIssues: () =>
      z
        .array(hostedSchema)
        .parse(json("issue", "list", "--state", "all", "--limit", "5000", ...hosted)),
    createIssue: ({ title, body, labels, assignees, milestone }) => {
      const args = ["issue", "create", "--title", title, "--body-file", "-"];
      const extra = [...many("--label", labels), ...many("--assignee", assignees)];
      const last = milestone ? ["--milestone", milestone] : [];
      const url = lastLine(gh(repo, [...args, ...extra, ...last], body));
      const number = Number(/\/issues\/(\d+)$/.exec(url)?.[1]);
      if (!number) {
        throw new CliError(`gh did not say which issue it made: ${url}`);
      }
      return { number, url };
    },
    closeIssue: (number) => void gh(repo, ["issue", "close", String(number)]),
    comment: (number, body) => {
      const answer = rest(repo, "POST", `${base}/issues/${String(number)}/comments`, { body });
      return z.object({ html_url: z.string() }).parse(JSON.parse(answer)).html_url;
    },
    assign: (number, logins) => {
      const url = `${base}/issues/${String(number)}/assignees`;
      const answer = JSON.parse(rest(repo, "POST", url, { assignees: logins })) as unknown;
      const shape = z.object({ assignees: z.array(z.object({ login: z.string() })).default([]) });
      return shape.parse(answer).assignees.map(({ login }) => login);
    },
    labels: () =>
      restList(repo, `${base}/labels?per_page=100`, nameSchema).map((label) => label.name),
    milestones: (state, other = repo.repo) => {
      const which = state === "all" ? "state=all&" : "";
      const url = `repos/${owner}/${other}/milestones?${which}per_page=100`;
      return restList(repo, url, milestoneSchema);
    },
    createMilestone: (title, description, due) => {
      const answer = rest(repo, "POST", `${base}/milestones`, {
        title,
        ...(description ? { description } : {}),
        // GitHub stores the day in its own time zone, so noon keeps the date.
        ...(due ? { due_on: `${due}T12:00:00Z` } : {}),
      });
      return milestoneSchema.parse(JSON.parse(answer));
    },

    readPull: (id) => readPullAnswer(json("pr", "view", id, "--json", PULL_FIELDS)),
    lastPull: (head, target) => {
      const args = ["pr", "list", "--head", head, "--base", target, "--state", "all"];
      const fields = ["--limit", "1", "--json", fieldsOf(outcomeSchema.shape)];
      const { code, stdout } = ask(...args, ...fields);
      if (code !== 0) {
        throw new CliError("gh could not read the pull requests. Check with: gh auth status");
      }
      const [found] = z.array(outcomeSchema).parse(JSON.parse(stdout));
      return found
        ? {
            url: found.url,
            state: found.state === "OPEN" ? "open" : found.state === "MERGED" ? "merged" : "closed",
            headCommit: found.headRefOid,
            mergeCommit: found.mergeCommit?.oid ?? null,
          }
        : null;
    },
    openPulls: ({ assignee, author, reviewer, head, base: target } = {}) => {
      const login = (text: string): string => resolveLogin(context, text);
      const filter = [
        ...(head === undefined ? [] : ["--head", head]),
        ...(target === undefined ? [] : ["--base", target]),
        ...(assignee === undefined ? [] : ["--assignee", login(assignee)]),
        ...(author === undefined ? [] : ["--author", login(author)]),
        ...(reviewer === undefined ? [] : ["--search", `review-requested:${login(reviewer)}`]),
      ];
      const args = ["pr", "list", "--state", "open", "--limit", "100", ...filter];
      return z
        .array(z.unknown())
        .parse(json(...args, "--json", PULL_FIELDS))
        .map(readPullAnswer);
    },
    createPull: ({ head, base: target, title, body, draft, labels, assignees }: PullDraft) => {
      const args = ["pr", "create", "--head", head, "--base", target, "--title", title];
      const extra = [...many("--label", labels), ...many("--assignee", assignees)];
      const all = [...args, "--body-file", "-", ...(draft ? ["--draft"] : []), ...extra];
      return lastLine(gh(repo, all, body));
    },
    editPull: (number, change) =>
      void rest(repo, "PATCH", `${base}/pulls/${String(number)}`, change),
    reviewPull: (pull, body) => {
      const send = (kind: string): ExecResult =>
        context.exec("gh", ["pr", "review", pull.url, kind, "--body-file", "-"], root, body);
      const approved = send("--approve");
      if (approved.code === 0) {
        return "approved";
      }
      const commented = /own pull request/i.test(approved.stderr) ? send("--comment") : approved;
      if (commented.code !== 0) {
        throw new CliError(`The review was not posted: ${commented.stderr.trim()}`);
      }
      return "commented";
    },
    mergePull: (pull, admin = false) => {
      const args = ["pr", "merge", pull.url, "--merge", "--match-head-commit", pull.headCommit];
      gh(repo, [...args, ...(admin ? ["--admin"] : [])]);
    },
    closePull: (pull) => void gh(repo, ["pr", "close", pull.url]),
    deleteBranch: (branch) =>
      void ask("api", "--method", "DELETE", `${base}/git/refs/heads/${branch}`),

    newestRun: (workflow, ref) => {
      const args = ["run", "list", "--workflow", workflow, ...(ref ? ["--branch", ref] : [])];
      const [run] = z.array(z.unknown()).parse(json(...args, "--limit", "1", "--json", RUN_FIELDS));
      return run === undefined ? null : readRunAnswer(run);
    },
    readRun: (id) => readRunAnswer(json("run", "view", String(id), "--json", RUN_FIELDS)),
    showLogs: (id, all) => {
      const log = all ? "--log" : "--log-failed";
      return context.run(["gh", "run", "view", String(id), log], root) === 0;
    },
    rerun: (id, all) => void gh(repo, ["run", "rerun", String(id), ...(all ? [] : ["--failed"])]),
    releaseUrl: (tag) => {
      const { code, stdout } = ask("release", "view", tag, "--json", "url", "--jq", ".url");
      return code === 0 ? stdout.trim() : null;
    },
    hasImage: (tags) => {
      const image = encodeURIComponent(repo.repo.toLowerCase());
      for (const kind of ["orgs", "users"]) {
        const url = `${kind}/${owner}/packages/container/${image}/versions?per_page=100`;
        const { code, stdout } = ask("api", url, "--jq", ".[].metadata.container.tags[]");
        if (code === 0) {
          return stdout.split(/\r?\n/).some((tag) => tags.includes(tag));
        }
      }
      return null;
    },

    visibility: () => {
      const { code, stdout, stderr } = ask("api", base, "--jq", ".visibility");
      if (code === 0) {
        return stdout.trim();
      }
      if (stderr.includes("HTTP 404")) {
        return null;
      }
      throw new CliError(`gh could not look for ${name}: ${stderr.trim()}`);
    },
    setVisibility: (visibility) => void rest(repo, "PATCH", base, { visibility }),
    createRepo: (visibility, description) =>
      void gh(repo, ["repo", "create", name, `--${visibility}`, "--description", description]),
    cloneUrl: () =>
      ask("config", "get", "git_protocol").stdout.trim() === "ssh"
        ? `git@github.com:${name}.git`
        : `https://github.com/${name}.git`,
    allowMergeCommitsOnly: (defaultBranch) =>
      void rest(repo, "PATCH", base, {
        default_branch: defaultBranch,
        allow_merge_commit: true,
        allow_squash_merge: false,
        allow_rebase_merge: false,
      }),
  };
}

/** The host of this checkout. */
export const openHost = (context: CliContext): CodeHost => createGithubHost(openGithub(context));
