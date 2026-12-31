// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { githubBoard } from "../board/github.js";
import { localBoard } from "../board/local.js";
import { assertClaimable, assertMove, parseStatus } from "../board/status.js";
import { allowed, NOTHING, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { openGithub } from "../github/client.js";
import { applyLabel, planLabels, readLabels } from "../github/labels.js";
import { auditOwner, planGuard } from "../github/org.js";
import { applyBoard, findProject, planBoard, readBoardSpec } from "../github/project.js";
import { parseGithubRemote } from "../mode/detect.js";
import type {
  Board,
  ClaimRequest,
  CliContext,
  CommandResult,
  GlobalOptions,
} from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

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

/**
 * The folder whose `.agents/tasks.json` counts. Git checks the file out in every worktree, so all
 * of them use the one of the main checkout. A worktree of a bare repo has none, and uses its own.
 */
function boardRoot(context: CliContext, root: string): string {
  const args = ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"];
  const { code, stdout } = context.exec("git", [...args, "--show-prefix"], root);
  const [own, common, prefix = ""] = stdout.split(/\r?\n/);
  if (code !== 0 || !own || !common || own === common || path.basename(common) !== ".git") {
    return root;
  }
  return path.join(path.dirname(common), prefix);
}

/** GitHub when the repo is there, `.agents/tasks.json` otherwise. `name` is another repo of the owner. */
export function openBoard(context: CliContext, name?: string): Board {
  const root = findRepoRoot(context.cwd);
  const { config } = loadConfig(root);
  const remote = context.exec("git", ["remote", "get-url", "origin"], root);
  const local =
    config?.github.mode === "local-only" ||
    remote.code !== 0 ||
    parseGithubRemote(remote.stdout) === null;
  if (local) {
    return localBoard(boardRoot(context, root));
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

/** `vk gh:issue:claim` */
export function claim(
  text: string,
  request: ClaimRequest,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const card = cardNumber(text);
  for (const value of [request.agent, request.role ?? "x"]) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
      throw new CliError(`"${value}" must use lowercase letters, digits and single dashes.`);
    }
  }
  const board = openBoard(context);
  if (options.dryRun) {
    assertClaimable(board.status(card));
  } else {
    board.claim(card, request);
  }
  return {
    data: { card, ...request, status: "in-progress", dryRun: options.dryRun },
    text: [`${options.dryRun ? "Would claim" : "Claimed"} ${text} for ${request.agent}.`],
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
