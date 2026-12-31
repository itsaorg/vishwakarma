// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import { gh, openGithub } from "../github/client.js";
import type { CliContext, CommandResult, GithubRepo, GlobalOptions } from "../types/index.js";
import { positive } from "../util/arguments.js";
import { isRecord, readJson } from "../util/read-json.js";

const runSchema = z.object({
  databaseId: z.int(),
  displayTitle: z.string(),
  headBranch: z.string().nullable(),
  status: z.string(),
  conclusion: z.string().nullable(),
  url: z.string(),
});
type WorkflowRun = z.infer<typeof runSchema>;
const FIELDS = Object.keys(runSchema.shape).join(",");
const POLL_MS = 10_000;
/** A run needs a moment to appear after a push. */
const APPEAR_MS = 120_000;

/** The newest run of a workflow, for a branch or tag when one is given. */
function newestRun(repo: GithubRepo, workflow: string, ref?: string): WorkflowRun | null {
  const args = ["run", "list", "--workflow", workflow, ...(ref ? ["--branch", ref] : [])];
  const text = gh(repo, [...args, "--limit", "1", "--json", FIELDS]);
  return z.array(runSchema).parse(JSON.parse(text))[0] ?? null;
}

const viewRun = (repo: GithubRepo, id: number): WorkflowRun =>
  runSchema.parse(JSON.parse(gh(repo, ["run", "view", String(id), "--json", FIELDS])));

/** Finds a run by its id, or by its workflow. With `wait` it may still have to appear. */
async function findRun(
  repo: GithubRepo,
  given: string,
  ref: string | undefined,
  wait: boolean,
): Promise<WorkflowRun> {
  if (/^\d+$/.test(given)) {
    return viewRun(repo, positive(given));
  }
  for (let waited = 0; ; waited += POLL_MS) {
    const run = newestRun(repo, given, ref);
    if (run) {
      return run;
    }
    if (!wait || waited >= APPEAR_MS) {
      throw new CliError(`${given} has no run${ref ? ` for ${ref}` : ""}.`);
    }
    await repo.context.sleep(POLL_MS);
  }
}

/** Waits until a run is done. */
async function followRun(
  repo: GithubRepo,
  run: WorkflowRun,
  minutes: number,
): Promise<WorkflowRun> {
  let now = run;
  for (let waited = 0; now.status !== "completed"; waited += POLL_MS) {
    if (waited >= minutes * 60_000) {
      throw new CliError(`${run.url} did not finish in ${String(minutes)} minutes.`);
    }
    repo.context.progress?.(`${now.status}: ${now.url}`);
    await repo.context.sleep(POLL_MS);
    now = viewRun(repo, run.databaseId);
  }
  return now;
}

const isGreen = ({ conclusion }: WorkflowRun): boolean => conclusion === "success";
const describeRun = (run: WorkflowRun): Pick<CommandResult, "data" | "text"> => ({
  data: {
    id: run.databaseId,
    title: run.displayTitle,
    ref: run.headBranch,
    status: run.status,
    conclusion: run.conclusion || null,
    url: run.url,
  },
  text: [`${run.conclusion || run.status}: ${run.displayTitle} ${run.url}`],
});

/** `vk gh:run:watch` */
export async function runWatch(
  given: string,
  ref: string | undefined,
  { minutes }: { minutes: string },
  context: CliContext,
): Promise<CommandResult> {
  const limit = positive(minutes);
  const repo = openGithub(context);
  const run = await followRun(repo, await findRun(repo, given, ref, true), limit);
  return { ...describeRun(run), exitCode: isGreen(run) ? 0 : 1 };
}

/** `vk gh:run:logs`: the logs go to stderr, like all logs. */
export async function runLogs(
  given: string,
  ref: string | undefined,
  { all = false }: { all?: boolean },
  context: CliContext,
): Promise<CommandResult> {
  const repo = openGithub(context);
  const run = await findRun(repo, given, ref, false);
  const id = String(run.databaseId);
  if (context.run(["gh", "run", "view", id, all ? "--log" : "--log-failed"], repo.root) !== 0) {
    throw new CliError(`The logs of ${run.url} could not be read.`);
  }
  return describeRun(run);
}

/** `vk gh:run:rerun` */
export async function runRerun(
  given: string,
  ref: string | undefined,
  { all = false, watch, minutes }: { all?: boolean; watch: boolean; minutes: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const limit = positive(minutes);
  const repo = openGithub(context);
  const run = await findRun(repo, given, ref, false);
  const { data } = describeRun(run);
  const plan = [
    `run ${all ? "every job" : "the failed jobs"} of ${run.url} again`,
    ...(watch ? ["wait for the result"] : []),
  ];
  return perform(plan, data, context, options, confirm, async () => {
    gh(repo, ["run", "rerun", String(run.databaseId), ...(all ? [] : ["--failed"])]);
    if (!watch) {
      return { data: {}, text: [`Started ${run.url} again`] };
    }
    // Right after the start, GitHub still shows the old result.
    await context.sleep(POLL_MS);
    const done = await followRun(repo, viewRun(repo, run.databaseId), limit);
    return { ...describeRun(done), exitCode: isGreen(done) ? 0 : 1 };
  });
}

/** Whether the container image of a tag exists. Null means that GitHub did not tell. */
function hasImage(repo: GithubRepo, tags: string[]): boolean | null {
  for (const kind of ["orgs", "users"]) {
    const image = encodeURIComponent(repo.repo.toLowerCase());
    const path = `${kind}/${repo.owner}/packages/container/${image}/versions?per_page=100`;
    const jq = ".[].metadata.container.tags[]";
    const answer = repo.context.exec("gh", ["api", path, "--jq", jq], repo.root);
    if (answer.code === 0) {
      return answer.stdout.split(/\r?\n/).some((name) => tags.includes(name));
    }
  }
  return null;
}

/** `vk gh:release:status` */
export async function releaseStatus(
  given: string | undefined,
  { watch = false, workflow, minutes }: { watch?: boolean; workflow: string; minutes: string },
  context: CliContext,
): Promise<CommandResult> {
  const limit = positive(minutes);
  const repo = openGithub(context);
  const pkg = readJson(path.join(repo.root, "package.json"));
  const version = isRecord(pkg) && typeof pkg.version === "string" ? pkg.version : null;
  const prefix = loadConfig(repo.root).config?.gitFlow.tagPrefix ?? "v";
  const tag = given ?? (version ? prefix + version : null);
  if (!tag) {
    throw new CliError("Pass the tag of the release, because package.json has no version.");
  }
  let run = watch ? await findRun(repo, workflow, tag, true) : newestRun(repo, workflow, tag);
  if (watch && run) {
    run = await followRun(repo, run, limit);
  }
  const view = ["release", "view", tag, "--json", "url", "--jq", ".url"];
  const release = context.exec("gh", view, repo.root);
  const url = release.code === 0 ? release.stdout.trim() : null;
  const wantsImage = existsSync(path.join(repo.root, "Dockerfile"));
  const image = wantsImage ? hasImage(repo, [tag, tag.replace(prefix, "")]) : null;
  const done = run?.status === "completed";
  const green = run !== null && isGreen(run);
  const ok = green && url !== null && image !== false;
  return {
    data: { tag, run: run && describeRun(run).data, release: url, image },
    text: [
      run ? `Workflow: ${run.conclusion || run.status} ${run.url}` : `Workflow: no run for ${tag}`,
      `Release: ${url ?? "none"}`,
      ...(wantsImage ? [`Image: ${image === null ? "unknown" : image ? "there" : "none"}`] : []),
    ],
    warnings:
      wantsImage && image === null
        ? ["The image could not be checked. gh needs: gh auth refresh -s read:packages"]
        : [],
    exitCode: ok ? 0 : run && !done ? 2 : 1,
  };
}
