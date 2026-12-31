// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { finishBranch } from "../git-flow/finish.js";
import { flowBranch, git, gitOk, gitRun, openFlow } from "../git-flow/repo.js";
import { gh, openGithub, resolveLogin, rest } from "../github/client.js";
import {
  assertMergeable,
  checkState,
  deleteRemoteBranch,
  hasConflict,
  isBehind,
  mergePull,
  openPulls,
  viewPull,
  waitForChecks,
  type Pull,
} from "../github/pulls.js";
import type {
  CliContext,
  CommandResult,
  FlowBranch,
  FlowContext,
  FlowType,
  GlobalOptions,
  MergeRequest,
  PullFilter,
} from "../types/index.js";
import { positive, readText } from "../util/arguments.js";

/** `vk gh:pr:checks`: exit code 1 when a check failed, 2 while there is no result. */
export async function pullChecks(
  text: string,
  { watch = false, minutes }: { watch?: boolean; minutes: string },
  context: CliContext,
): Promise<CommandResult> {
  const id = String(positive(text));
  const repo = openGithub(context);
  const pull = watch ? await waitForChecks(repo, id, positive(minutes)) : viewPull(repo, id);
  const state = checkState(pull);
  const checks = (pull.statusCheckRollup ?? []).map((item) => ({
    name: item.name ?? item.context ?? "",
    result: (item.conclusion || item.state || item.status || "unknown").toLowerCase(),
  }));
  return {
    data: { number: pull.number, url: pull.url, state, checks },
    text: [`${pull.url}: ${state}`, ...checks.map(({ name, result }) => `${result}  ${name}`)],
    exitCode: { green: 0, failed: 1, pending: 2, none: 2 }[state] as 0 | 1 | 2,
  };
}

/** `vk gh:pr:list`: the open pull requests, and what each one waits for. */
export function pullList(filter: PullFilter, context: CliContext): CommandResult {
  const { assignee, author, reviewer } = filter;
  const login = (text: string): string => resolveLogin(context, text);
  const found = openPulls(openGithub(context), [
    ...(assignee === undefined ? [] : ["--assignee", login(assignee)]),
    ...(author === undefined ? [] : ["--author", login(author)]),
    ...(reviewer === undefined ? [] : ["--search", `review-requested:${login(reviewer)}`]),
  ]);
  const pulls = found.map((pull) => ({
    number: pull.number,
    title: pull.title,
    url: pull.url,
    author: pull.author?.login ?? null,
    branch: pull.headRefName,
    base: pull.baseRefName,
    commit: pull.headRefOid,
    draft: pull.isDraft,
    fork: pull.isCrossRepository ?? false,
    checks: checkState(pull),
    review: pull.reviewDecision?.toLowerCase().replaceAll("_", "-") || null,
    conflict: hasConflict(pull),
    behind: isBehind(pull),
  }));
  const describe = (pull: (typeof pulls)[number]): string => {
    const notes = [
      `checks: ${pull.checks}`,
      ...(pull.draft ? ["draft"] : []),
      ...(pull.review ? [pull.review] : []),
      ...(pull.conflict ? ["conflict"] : pull.behind ? ["behind"] : []),
    ];
    return `#${String(pull.number)} ${pull.title} -> ${pull.base} (${notes.join(", ")})`;
  };
  return {
    data: { pulls },
    text: pulls.length > 0 ? pulls.map(describe) : ["No open pull request matches."],
    // `openPulls` asks for 100 at most.
    ...(pulls.length === 100 ? { warnings: ["There may be more than these 100."] } : {}),
  };
}

/** `vk gh:pr:edit` */
export function pullEdit(
  text: string,
  { title, bodyFile }: { title?: string; bodyFile?: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const number = positive(text);
  if (!title && !bodyFile) {
    throw new CliError("Pass a new --title, a new --body-file, or both.");
  }
  const body = bodyFile === undefined ? undefined : readText(context, bodyFile);
  const repo = openGithub(context);
  const what = [...(title ? ["title"] : []), ...(bodyFile ? ["text"] : [])].join(" and ");
  const plan = [`change the ${what} of pull request #${text}`];
  return perform(plan, { number, title }, context, options, confirm, () => {
    rest(repo, "PATCH", `repos/${repo.owner}/${repo.repo}/pulls/${String(number)}`, {
      ...(title ? { title } : {}),
      ...(body === undefined ? {} : { body }),
    });
    return {};
  });
}

/** `vk gh:pr:assign` */
export function pullAssign(
  text: string,
  logins: string[],
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const number = positive(text);
  const repo = openGithub(context);
  const plan = [`assign ${logins.join(", ")} to #${text}`];
  return perform(plan, { number, assignees: logins }, context, options, confirm, () => {
    const path = `repos/${repo.owner}/${repo.repo}/issues/${String(number)}/assignees`;
    const answer = JSON.parse(rest(repo, "POST", path, { assignees: logins })) as {
      assignees?: { login: string }[];
    };
    const now = (answer.assignees ?? []).map(({ login }) => login.toLowerCase());
    // GitHub leaves out people it cannot assign, and says nothing about it.
    const missing = logins.filter((login) => !now.includes(login.toLowerCase()));
    if (missing.length > 0) {
      throw new CliError(`GitHub did not assign ${missing.join(", ")}. Are they in this repo?`);
    }
    return {};
  });
}

/** Approves a pull request, or leaves the review as a comment on one's own. */
function review(flow: FlowContext, pull: Pull, body: string): "approved" | "commented" {
  const send = (kind: string) =>
    flow.cli.exec("gh", ["pr", "review", pull.url, kind, "--body-file", "-"], flow.root, body);
  const approved = send("--approve");
  if (approved.code === 0) {
    return "approved";
  }
  const commented = /own pull request/i.test(approved.stderr) ? send("--comment") : approved;
  if (commented.code !== 0) {
    throw new CliError(`The review was not posted: ${commented.stderr.trim()}`);
  }
  return "commented";
}

/** The Git Flow branch of a pull request. */
function pullBranch(flow: FlowContext, pull: Pull): FlowBranch {
  const { headRefName: head, baseRefName: base } = pull;
  const found = Object.entries(flow.config.prefixes).find(([, prefix]) => head.startsWith(prefix));
  if (!found || pull.isCrossRepository) {
    throw new CliError(`${head} is not a Git Flow branch of this repo. Pass --no-merge.`);
  }
  const [type, prefix] = found as [FlowType, string];
  const item = flowBranch(flow, type, head.slice(prefix.length));
  if ((type === "release" || type === "hotfix") && base !== item.target) {
    throw new CliError(`${head} goes to ${base}, not to ${item.target}.`, ExitCode.blocked);
  }
  return { ...item, target: base };
}

/** `vk gh:pr:review:merge` */
export function pullReviewMerge(
  text: string,
  {
    bodyFile,
    merge,
    ...request
  }: { bodyFile: string; merge: boolean } & Omit<MergeRequest, "merge">,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const id = String(positive(text));
  const body = readText(context, bodyFile);
  const flow = openFlow(context, options);
  const repo = openGithub(context);
  const pull = viewPull(repo, id);
  if (pull.state !== "OPEN") {
    throw new CliError(`${pull.url} is ${pull.state.toLowerCase()}, not open.`, ExitCode.blocked);
  }
  const item = merge ? pullBranch(flow, pull) : null;
  const rules: MergeRequest = { ...request, merge: true, allowUnapproved: true };
  if (item) {
    // A review says that the change may go in, so it only comes after the checks.
    // Finish checks again, also whether somebody else still asks for changes.
    assertMergeable(repo, { ...pull, reviewDecision: null }, rules);
  }
  const plan = [
    `review ${pull.url}`,
    ...(item ? [`merge it into ${item.target}`, `finish ${item.branch}`] : []),
  ];
  const data = { number: pull.number, url: pull.url };
  return perform(plan, data, context, options, confirm, async () => {
    if (item && !gitOk(flow, ["show-ref", "--verify", "-q", `refs/heads/${item.branch}`])) {
      gitRun(flow, ["fetch", "--quiet", "origin"]);
      git(flow, ["branch", "--no-track", item.branch, pull.headRefOid]);
    }
    const result = review(flow, pull, body);
    if (!item) {
      return { data: { review: result }, text: [`Review ${result}: ${pull.url}`] };
    }
    const sure = { ...flow, options: { ...options, yes: true } };
    const finished = await finishBranch(sure, item, confirm, rules);
    return {
      data: { review: result, branch: item.branch, tag: finished.data.tag },
      text: [`Review ${result}: ${pull.url}`, ...finished.text],
      warnings: finished.warnings ?? [],
    };
  });
}

const isDependabot = ({ author }: Pull): boolean =>
  ["app/dependabot", "dependabot[bot]", "dependabot"].includes(author?.login ?? "");

/** `vk gh:pr:dependabot list` */
export function dependabotList(context: CliContext): CommandResult {
  const pulls = openPulls(openGithub(context))
    .filter(isDependabot)
    .map((pull) => ({
      number: pull.number,
      title: pull.title,
      url: pull.url,
      base: pull.baseRefName,
      checks: checkState(pull),
      behind: isBehind(pull),
    }));
  return {
    data: { pulls },
    text: pulls.length
      ? pulls.map(
          ({ number, title, checks, base, behind }) =>
            `#${String(number)} ${title} -> ${base} (checks: ${checks}${behind ? ", behind" : ""})`,
        )
      : ["Dependabot has no open pull requests."],
  };
}

/** Reads an open pull request of Dependabot, and refuses any other. */
function dependabotPull(text: string, context: CliContext) {
  const repo = openGithub(context);
  const pull = viewPull(repo, String(positive(text)));
  if (!isDependabot(pull)) {
    throw new CliError(`${pull.url} is not from Dependabot.`, ExitCode.blocked);
  }
  if (pull.state !== "OPEN") {
    throw new CliError(`${pull.url} is ${pull.state.toLowerCase()}, not open.`, ExitCode.blocked);
  }
  return { repo, pull };
}

/** `vk gh:pr:dependabot merge` */
export function dependabotMerge(
  text: string,
  { minutes, admin = false }: { minutes: string; admin?: boolean },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const limit = positive(minutes);
  const { repo, pull } = dependabotPull(text, context);
  const { develop } = openFlow(context, options).config.branches;
  if (pull.baseRefName !== develop) {
    throw new CliError(
      `${pull.url} goes to ${pull.baseRefName}, not to ${develop}.`,
      ExitCode.blocked,
    );
  }
  const plan = [
    ...(isBehind(pull) ? ["ask Dependabot to rebase"] : []),
    "wait for the checks",
    `merge ${pull.url} into ${develop}`,
  ];
  const data = { number: pull.number, url: pull.url };
  return perform(plan, data, context, options, confirm, async () => {
    if (isBehind(pull)) {
      gh(repo, ["pr", "comment", pull.url, "--body", "@dependabot rebase"]);
    }
    const ready = await waitForChecks(repo, pull.url, limit, true);
    assertMergeable(repo, ready, { allowUnapproved: true });
    mergePull(repo, ready, admin);
    deleteRemoteBranch(repo, ready.headRefName);
    return {};
  });
}

/** `vk gh:pr:dependabot close` */
export function dependabotClose(
  text: string,
  { commentFile }: { commentFile: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const { repo, pull } = dependabotPull(text, context);
  const body = readText(context, commentFile);
  const plan = [`comment on ${pull.url}`, "close it", `delete ${pull.headRefName} on origin`];
  const data = { number: pull.number, url: pull.url };
  return perform(plan, data, context, options, confirm, () => {
    gh(repo, ["pr", "comment", pull.url, "--body-file", "-"], body);
    gh(repo, ["pr", "close", pull.url]);
    deleteRemoteBranch(repo, pull.headRefName);
    return {};
  });
}
