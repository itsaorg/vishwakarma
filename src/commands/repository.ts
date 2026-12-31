// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { openFlow } from "../git-flow/repo.js";
import { createGithubHost, openHost } from "../github/host.js";
import { parseGithubRemote } from "../mode/detect.js";
import type { CliContext, CommandResult, GlobalOptions, Visibility } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";

interface VisibilityFlags {
  public?: boolean;
  private?: boolean;
}

/** Reads `--public` or `--private`. There is no default, because a wrong guess leaks a repo. */
function visibilityOf(flags: VisibilityFlags): Visibility {
  if (Boolean(flags.public) === Boolean(flags.private)) {
    throw new CliError("Pass either --public or --private.");
  }
  return flags.public ? "public" : "private";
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
  const { root, vcs } = flow;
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
  const host = createGithubHost({ context, root, config: null, ...parsed });
  const { name } = host;
  const origin = vcs.remoteUrl();
  const there = origin === null ? null : parseGithubRemote(origin);
  if (origin !== null && `${there?.owner ?? ""}/${there?.repo ?? ""}` !== name) {
    throw new CliError(`origin already leads to ${origin}.`, ExitCode.blocked);
  }
  for (const branch of [main, develop]) {
    if (!vcs.hasBranch(branch)) {
      throw new CliError(`There is no local branch ${branch} to push.`);
    }
  }
  const now = host.visibility();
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
      host.createRepo(visibility, about);
    }
    if (origin === null) {
      vcs.addRemote(host.cloneUrl());
    }
    vcs.publish(main, develop);
    host.allowMergeCommitsOnly(main);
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
  const host = openHost(context);
  const { name } = host;
  const now = host.visibility();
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
    host.setVisibility(wanted);
    if (host.visibility() !== wanted) {
      throw new CliError(`${name} is still ${String(now)}.`);
    }
    return { data: { changed: true }, text: [`${name} is now ${wanted}.`] };
  });
}
