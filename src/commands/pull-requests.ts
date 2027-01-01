// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { finishBranch } from "../git-flow/finish.js";
import { flowBranch, openFlow } from "../git-flow/repo.js";
import { openHost } from "../github/host.js";
import { assertMergeable, waitForChecks } from "../code-host/pulls.js";
import type {
  CliContext,
  CommandResult,
  FlowBranch,
  FlowContext,
  FlowType,
  GlobalOptions,
  MergeRequest,
  Pull,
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
  const host = openHost(context);
  const pull = watch
    ? await waitForChecks(host, context, id, positive(minutes))
    : host.readPull(id);
  const { checkState: state, checks } = pull;
  return {
    data: { number: pull.number, url: pull.url, state, checks },
    text: [`${pull.url}: ${state}`, ...checks.map(({ name, result }) => `${result}  ${name}`)],
    exitCode: { green: 0, failed: 1, pending: 2, none: 2 }[state] as 0 | 1 | 2,
  };
}

/** `vk gh:pr:list`: the open pull requests, and what each one waits for. */
export function pullList(filter: PullFilter, context: CliContext): CommandResult {
  const pulls = openHost(context)
    .openPulls(filter)
    .map((pull) => ({
      number: pull.number,
      title: pull.title,
      url: pull.url,
      author: pull.author,
      branch: pull.head,
      base: pull.base,
      commit: pull.headCommit,
      draft: pull.draft,
      fork: pull.fork,
      checks: pull.checkState,
      review: pull.review,
      conflict: pull.conflict,
      behind: pull.behind,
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
  const host = openHost(context);
  const what = [...(title ? ["title"] : []), ...(bodyFile ? ["text"] : [])].join(" and ");
  const plan = [`change the ${what} of pull request #${text}`];
  return perform(plan, { number, title }, context, options, confirm, () => {
    host.editPull(number, {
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
  const host = openHost(context);
  const plan = [`assign ${logins.join(", ")} to #${text}`];
  return perform(plan, { number, assignees: logins }, context, options, confirm, () => {
    const now = host.assign(number, logins).map((login) => login.toLowerCase());
    // GitHub leaves out people it cannot assign, and says nothing about it.
    const missing = logins.filter((login) => !now.includes(login.toLowerCase()));
    if (missing.length > 0) {
      throw new CliError(`GitHub did not assign ${missing.join(", ")}. Are they in this repo?`);
    }
    return {};
  });
}

/** The Git Flow branch of a pull request. */
function pullBranch(flow: FlowContext, pull: Pull): FlowBranch {
  const { head, base } = pull;
  const found = Object.entries(flow.config.prefixes).find(([, prefix]) => head.startsWith(prefix));
  if (!found || pull.fork) {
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
  const host = openHost(context);
  const pull = host.readPull(id);
  if (pull.state !== "open") {
    throw new CliError(`${pull.url} is ${pull.state}, not open.`, ExitCode.blocked);
  }
  const item = merge ? pullBranch(flow, pull) : null;
  const rules: MergeRequest = { ...request, merge: true, allowUnapproved: true };
  if (item) {
    // A review says that the change may go in, so it only comes after the checks.
    // Finish checks again, also whether somebody else still asks for changes.
    assertMergeable(flow.root, { ...pull, review: null }, rules);
  }
  const plan = [
    `review ${pull.url}`,
    ...(item ? [`merge it into ${item.target}`, `finish ${item.branch}`] : []),
  ];
  const data = { number: pull.number, url: pull.url };
  return perform(plan, data, context, options, confirm, async () => {
    if (item && !flow.vcs.hasBranch(item.branch)) {
      flow.vcs.fetch();
      flow.vcs.createBranch(item.branch, pull.headCommit);
    }
    const result = host.reviewPull(pull, body);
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
  ["app/dependabot", "dependabot[bot]", "dependabot"].includes(author ?? "");

/** `vk gh:pr:dependabot list` */
export function dependabotList(context: CliContext): CommandResult {
  const pulls = openHost(context)
    .openPulls()
    .filter(isDependabot)
    .map((pull) => ({
      number: pull.number,
      title: pull.title,
      url: pull.url,
      base: pull.base,
      checks: pull.checkState,
      behind: pull.behind,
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
  const host = openHost(context);
  const pull = host.readPull(String(positive(text)));
  if (!isDependabot(pull)) {
    throw new CliError(`${pull.url} is not from Dependabot.`, ExitCode.blocked);
  }
  if (pull.state !== "open") {
    throw new CliError(`${pull.url} is ${pull.state}, not open.`, ExitCode.blocked);
  }
  return { host, pull };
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
  const { host, pull } = dependabotPull(text, context);
  const flow = openFlow(context, options);
  const { develop } = flow.config.branches;
  if (pull.base !== develop) {
    throw new CliError(`${pull.url} goes to ${pull.base}, not to ${develop}.`, ExitCode.blocked);
  }
  const plan = [
    ...(pull.behind ? ["ask Dependabot to rebase"] : []),
    "wait for the checks",
    `merge ${pull.url} into ${develop}`,
  ];
  const data = { number: pull.number, url: pull.url };
  return perform(plan, data, context, options, confirm, async () => {
    if (pull.behind) {
      host.comment(pull.number, "@dependabot rebase");
    }
    const ready = await waitForChecks(host, context, pull.url, limit, true);
    assertMergeable(flow.root, ready, { allowUnapproved: true });
    host.mergePull(ready, admin);
    host.deleteBranch(ready.head);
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
  const { host, pull } = dependabotPull(text, context);
  const body = readText(context, commentFile);
  const plan = [`comment on ${pull.url}`, "close it", `delete ${pull.head} on origin`];
  const data = { number: pull.number, url: pull.url };
  return perform(plan, data, context, options, confirm, () => {
    host.comment(pull.number, body);
    host.closePull(pull);
    host.deleteBranch(pull.head);
    return {};
  });
}
