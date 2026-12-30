// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { git, gitOk, gitRun, openFlow } from "../git-flow/repo.js";
import { gh, openGithub, rest } from "../github/client.js";
import { parseGithubRemote } from "../mode/detect.js";
import type { CliContext, CommandResult, GhRunner, GlobalOptions } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";

interface VisibilityFlags {
  public?: boolean;
  private?: boolean;
}

/** Reads `--public` or `--private`. There is no default, because a wrong guess leaks a repo. */
function visibilityOf(flags: VisibilityFlags): "public" | "private" {
  if (Boolean(flags.public) === Boolean(flags.private)) {
    throw new CliError("Pass either --public or --private.");
  }
  return flags.public ? "public" : "private";
}

/** The visibility of a repo, or null when it does not exist. */
function readVisibility(runner: GhRunner, name: string): string | null {
  const args = ["api", `repos/${name}`, "--jq", ".visibility"];
  const answer = runner.context.exec("gh", args, runner.root);
  if (answer.code === 0) {
    return answer.stdout.trim();
  }
  if (answer.stderr.includes("HTTP 404")) {
    return null;
  }
  throw new CliError(`gh could not look for ${name}: ${answer.stderr.trim()}`);
}

/** `vk gh:repo:create`: creates the repo, pushes main and develop, and allows merge commits only. */
export function repoCreate(
  given: string | undefined,
  flags: VisibilityFlags,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const visibility = visibilityOf(flags);
  const flow = openFlow(context, options);
  const { root } = flow;
  const { main, develop } = flow.config.branches;
  const raw = readJson(path.join(root, "package.json"));
  const pkg = isRecord(raw) ? raw : {};
  const from = isRecord(pkg.repository) ? pkg.repository.url : pkg.repository;
  const link = typeof from === "string" ? from.replace(/^git\+/, "").replace(/^github:/, "") : "";
  const text = given ?? link;
  const parsed = parseGithubRemote(
    /^[\w.-]+\/[\w.-]+$/.test(text) ? `https://github.com/${text}` : text,
  );
  if (!parsed) {
    throw new CliError("Pass the repo as owner/name, or set repository in package.json.");
  }
  const name = `${parsed.owner}/${parsed.repo}`;
  const origin = context.exec("git", ["remote", "get-url", "origin"], root);
  const there = origin.code === 0 ? parseGithubRemote(origin.stdout) : null;
  if (origin.code === 0 && `${there?.owner ?? ""}/${there?.repo ?? ""}` !== name) {
    throw new CliError(`origin already leads to ${origin.stdout.trim()}.`, ExitCode.blocked);
  }
  for (const branch of [main, develop]) {
    if (!gitOk(flow, ["show-ref", "--verify", "-q", `refs/heads/${branch}`])) {
      throw new CliError(`There is no local branch ${branch} to push.`);
    }
  }
  const runner = { context, root };
  const now = readVisibility(runner, name);
  if (now !== null && now !== visibility) {
    throw new CliError(`${name} already exists and is ${now}.`, ExitCode.blocked);
  }
  const plan = [
    now === null ? `create the ${visibility} repo ${name}` : `use the ${visibility} repo ${name}`,
    `push ${main} and ${develop}`,
    "allow merge commits only",
  ];
  const url = `https://github.com/${name}`;
  return perform(plan, { name, visibility, url }, context, options, confirm, () => {
    if (now === null) {
      const about = typeof pkg.description === "string" ? pkg.description : "";
      gh(runner, ["repo", "create", name, `--${visibility}`, "--description", about]);
    }
    if (origin.code !== 0) {
      const ssh = context.exec("gh", ["config", "get", "git_protocol"], root).stdout.trim();
      git(flow, [
        "remote",
        "add",
        "origin",
        ssh === "ssh" ? `git@github.com:${name}.git` : `${url}.git`,
      ]);
    }
    gitRun(flow, ["push", "--set-upstream", "origin", main, develop]);
    const settings = {
      default_branch: main,
      allow_merge_commit: true,
      allow_squash_merge: false,
      allow_rebase_merge: false,
    };
    gh(
      runner,
      ["api", "--method", "PATCH", `repos/${name}`, "--input", "-"],
      JSON.stringify(settings),
    );
    return {};
  });
}

/** `vk gh:repo:visibility` */
export async function repoVisibility(
  flags: VisibilityFlags,
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const wanted = visibilityOf(flags);
  const repo = openGithub(context);
  const name = `${repo.owner}/${repo.repo}`;
  const now = readVisibility(repo, name);
  const data = { name, before: now, visibility: wanted };
  if (now === wanted) {
    return { data: { ...data, changed: false }, text: [`${name} is already ${wanted}.`] };
  }
  const effect =
    wanted === "public"
      ? "everybody can then read it, with its whole history"
      : "it then loses its stars and watchers, and its public forks are cut off";
  const plan = [`make ${name} ${wanted} (${effect})`];
  return perform(plan, data, context, options, confirm, () => {
    rest(repo, "PATCH", `repos/${name}`, { visibility: wanted });
    if (readVisibility(repo, name) !== wanted) {
      throw new CliError(`${name} is still ${String(now)}.`);
    }
    return { data: { changed: true }, text: [`${name} is now ${wanted}.`] };
  });
}
