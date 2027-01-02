// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { githubBoard } from "../board/github.js";
import { assertExpired, deviceId, leaseMinutes, lost } from "../board/lease.js";
import { localBoard } from "../board/local.js";
import { assertClaimable, assertMove, parseStatus } from "../board/status.js";
import { allowed, NOTHING, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { listAccounts } from "../github/account.js";
import { openGithub } from "../github/client.js";
import { applyLabel, planLabels, readLabels } from "../github/labels.js";
import { auditOwner, planGuard } from "../github/org.js";
import { applyBoard, findProject, planBoard, readBoardSpec } from "../github/project.js";
import { listGithubWork, listOrganizations } from "../github/work.js";
import { parseGithubRemote } from "../mode/detect.js";
import type {
  Board,
  ClaimDetails,
  CliContext,
  CommandResult,
  GlobalOptions,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";
import { createGit } from "../vcs/git.js";

/** `vk gh:account:list` */
export function accountList(withOrganizations: boolean, context: CliContext): CommandResult {
  const signedIn = listAccounts(context);
  const { accounts, warnings } = withOrganizations
    ? listOrganizations(context, signedIn)
    : { accounts: signedIn, warnings: [] };
  const text =
    accounts.length === 0
      ? ["No GitHub account is signed in."]
      : accounts.flatMap(({ host, login, active, state, scopes, ...more }) => {
          const mark = active ? "*" : " ";
          const status = state === "success" ? "" : ` [${state}]`;
          const list = scopes.length > 0 ? ` (${scopes.join(", ")})` : "";
          const names = "organizations" in more ? (more.organizations ?? []) : [];
          return [
            `${mark} ${host}  ${login}${status}${list}`,
            ...names.map((name) => `    ${name}`),
          ];
        });
  return { data: { accounts }, text, warnings };
}

/** `vk gh:work:list` */
export function workList(ignore: string[], context: CliContext): CommandResult {
  const work = listGithubWork(context, ignore);
  const { account, organizations, projects, repos, issues, pullRequests, unreadable } = work;
  const warnings = unreadable.map(
    ({ what, target, reason }) => `Could not read ${what} of ${target}: ${reason}`,
  );
  const section = (title: string, lines: string[]): string[] =>
    lines.length === 0
      ? [`${title}: none`]
      : [`${title} (${String(lines.length)}):`, ...lines.map((line) => `  ${line}`)];
  const text = [
    `Account: ${account}`,
    organizations.length === 0
      ? "Organizations: none"
      : `Organizations (${String(organizations.length)}): ${organizations.map(({ login }) => login).join(", ")}`,
    ...section(
      "Projects",
      projects.map(
        ({ owner, number, title, url, closed }) =>
          `${owner}#${String(number)} ${title}${closed ? " [closed]" : ""} (${url})`,
      ),
    ),
    ...section(
      "Repos",
      repos.map(({ name, private: isPrivate, archived }) => {
        const flags = [isPrivate ? "private" : "public", ...(archived ? ["archived"] : [])];
        return `${name} (${flags.join(", ")})`;
      }),
    ),
    ...section(
      "Open issues",
      issues.map(({ repo, number, title, labels }) => {
        const extra = labels.length > 0 ? ` (${labels.join(", ")})` : "";
        return `${repo}#${String(number)} ${title}${extra}`;
      }),
    ),
    ...section(
      "Open pull requests",
      pullRequests.map(({ repo, number, title, draft, labels }) => {
        const tags = [...(draft ? ["draft"] : []), ...labels];
        const extra = tags.length > 0 ? ` (${tags.join(", ")})` : "";
        return `${repo}#${String(number)} ${title}${extra}`;
      }),
    ),
    ...(unreadable.length > 0
      ? section(
          "Unreadable",
          unreadable.map(({ what, target, reason }) => `${what} of ${target}: ${reason}`),
        )
      : []),
  ];
  return { data: { ...work }, text, warnings };
}

/** Reads the board and works out what it misses. */
function inspect(login: string | undefined, context: CliContext) {
  const repo = openGithub(context);
  const owner = login ?? repo.config?.github.owner ?? repo.owner;
  const spec = readBoardSpec(repo.root);
  const { project } = findProject(repo, owner, spec.title);
  const plan = planBoard(spec, project);
  const names = (items: { name: string }[]): string[] => items.map(({ name }) => name);
  const missing = {
    fields: names(plan.create),
    options: names(plan.update),
    views: names(plan.views),
  };
  const lines = Object.entries(missing).map(
    ([kind, list]) => `Missing ${kind}: ${list.join(", ") || "none"}`,
  );
  return { repo, owner, spec, project, missing, lines };
}

/** `vk gh:project:inspect` */
export function boardInspect(login: string | undefined, context: CliContext): CommandResult {
  const { spec, owner, project, missing, lines } = inspect(login, context);
  return {
    data: { title: spec.title, owner, url: project?.url ?? null, missing },
    text: [
      project ? `${spec.title}: ${project.url}` : `${owner} has no board "${spec.title}".`,
      ...lines,
    ],
  };
}

/** `vk gh:project:init` */
export async function boardInit(
  login: string | undefined,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const { repo, spec, owner, project, missing, lines } = inspect(login, context);
  const verb = project ? "Update" : "Create";
  if (options.dryRun) {
    return {
      data: { title: spec.title, owner, url: project?.url ?? null, missing, dryRun: true },
      text: [`Would ${verb.toLowerCase()} "${spec.title}" for ${owner}`, ...lines],
    };
  }
  if (
    !(await allowed(`${verb} the board "${spec.title}" for ${owner}?`, context, options, confirm))
  ) {
    return NOTHING;
  }
  const url = applyBoard(repo, owner, spec);
  return { data: { title: spec.title, owner, url, dryRun: false }, text: [`${verb}d ${url}`] };
}

/** `vk gh:label:sync` */
export async function labelSync(
  migrate: boolean,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const repo = openGithub(context);
  const changes = planLabels(repo, readLabels(repo.root), migrate);
  const text = changes.map(
    ({ action, name, from }) => `${action} ${from === undefined ? "" : `${from} -> `}${name}`,
  );
  const data = { changes: changes.map(({ action, name, from }) => ({ action, name, from })) };
  if (changes.length === 0) {
    return { data, text: ["The labels are up to date."] };
  }
  if (options.dryRun) {
    return { data: { ...data, dryRun: true }, text: text.map((line) => `Would ${line}`) };
  }
  context.stderr(`${text.join("\n")}\n`);
  const question = `Make ${String(changes.length)} label changes in ${repo.owner}/${repo.repo}?`;
  if (!(await allowed(question, context, options, confirm))) {
    return NOTHING;
  }
  for (const change of changes) {
    applyLabel(repo, change);
  }
  return { data, text: [`Made ${String(changes.length)} label changes.`] };
}

/** GitHub when the repo is there, `.agents/tasks.json` otherwise. `name` is another repo of the owner. */
export function openBoard(context: CliContext, name?: string): Board {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  const vcs = createGit(context, root);
  const url = vcs.remoteUrl();
  const local =
    config?.github.mode === "local-only" || url === null || parseGithubRemote(url) === null;
  if (local) {
    // Git checks `.agents/tasks.json` out in every worktree, so all of them use the main one.
    return localBoard(vcs.inMainCheckout());
  }
  const repo = openGithub(context);
  return githubBoard(name ? { ...repo, repo: name } : repo);
}

/** Reads a card number. */
export function cardNumber(text: string): number {
  if (!/^[1-9]\d{0,8}$/.test(text)) {
    throw new CliError(`"${text}" is not a card number.`);
  }
  return Number(text);
}

/** What `vk gh:issue:claim` was asked for. */
interface ClaimOptions {
  agent: string;
  role?: string;
  device?: string;
  lease?: string;
  takeOver?: boolean;
}

/** `vk gh:issue:claim` */
export function claim(
  text: string,
  { agent, role, device, lease, takeOver = false }: ClaimOptions,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const card = cardNumber(text);
  for (const value of [agent, role ?? "x", device ?? "x"]) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
      throw new CliError(`"${value}" must use lowercase letters, digits and single dashes.`);
    }
  }
  const minutes = lease === undefined ? null : leaseMinutes(lease);
  const board = openBoard(context);
  const data = { card, agent, role, status: "in-progress", dryRun: options.dryRun };
  if (options.dryRun) {
    const status = board.status(card);
    if (takeOver && status !== "ready") {
      assertExpired(card, status, board.view(card).claim);
    } else {
      assertClaimable(status);
    }
    return { data, text: [`Would claim ${text} for ${agent}.`] };
  }
  const made = board.claim(card, {
    agent,
    role,
    device: device ?? deviceId(context.home),
    lease: minutes,
    takeOver,
  });
  return {
    data: { ...data, claim: made },
    text: [`Claimed ${text} for ${agent}.`, ...hint(card, made)],
  };
}

/** How to keep a claim that can run out. */
const hint = (card: number, { id, expiresAt }: ClaimDetails): string[] =>
  expiresAt
    ? [`It ends at ${expiresAt}. Renew it with: vk gh:issue:renew ${String(card)} --claim ${id}`]
    : [];

/** `vk gh:issue:renew`: a sign of life from the agent that has the card. */
export function renew(
  text: string,
  id: string,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const card = cardNumber(text);
  if (!/^[\w-]{1,64}$/.test(id)) {
    throw new CliError(`"${id}" is not the id of a claim.`);
  }
  const board = openBoard(context);
  if (options.dryRun) {
    const { claim: now } = board.view(card);
    if (now?.id !== id) {
      throw lost(card);
    }
    return {
      data: { card, claim: now, dryRun: true },
      text: [`Would renew the claim on ${text}.`],
    };
  }
  const made = board.renew(card, id);
  return {
    data: { card, claim: made, dryRun: false },
    text: [`Renewed the claim on ${text}. It ends at ${made.expiresAt ?? "no fixed time"}.`],
  };
}

/** `vk gh:issue:move` */
export function move(
  text: string,
  wanted: string,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const card = cardNumber(text);
  const status = parseStatus(wanted);
  const board = openBoard(context);
  if (options.dryRun) {
    assertMove(board.status(card), status);
  } else {
    board.move(card, status);
  }
  return {
    data: { card, status, dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would move" : "Moved"} ${text} to ${status}.`],
  };
}

/** `vk gh:org:audit` */
export function orgAudit(context: CliContext): CommandResult {
  const repo = openGithub(context);
  const { plan, repos } = auditOwner(repo);
  return {
    data: { owner: repo.owner, plan, repos },
    text: [
      `${repo.owner} is on the ${plan ?? "unknown"} plan.`,
      ...repos.map(
        ({ name, private: isPrivate, guarded, use }) =>
          `${guarded ? "✅" : "⚠️ "} ${name} (${isPrivate ? "private" : "public"}): ${
            guarded ? "guarded" : `not guarded, use a ${use}`
          }`,
      ),
    ],
  };
}

/** `vk gh:org:ruleset` */
export async function orgRuleset(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const plan = planGuard(openGithub(context));
  const { kind, target } = plan;
  const what = kind === "ruleset" ? `the ruleset of ${target}` : target;
  const extra =
    kind === "workflow"
      ? ["GitHub Free does not enforce rulesets on private repos. Also run: vk hook install"]
      : [];
  if (options.dryRun) {
    return { data: { kind, target, dryRun: true }, text: [`Would write ${what}`, ...extra] };
  }
  if (!(await allowed(`Write ${what}?`, context, options, confirm))) {
    return NOTHING;
  }
  plan.apply();
  return { data: { kind, target, dryRun: false }, text: [`Wrote ${what}`, ...extra] };
}
