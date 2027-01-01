// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { loadConfig } from "../config/load.js";
import type { CodeHost } from "../code-host/code-host.js";
import { openHost } from "../github/host.js";
import type { CliContext, CommandResult, GlobalOptions, WorkflowRun } from "../types/index.js";
import { positive } from "../util/arguments.js";
import { isRecord, readJson } from "../util/read-json.js";
import { findRepoRoot } from "../util/repo-root.js";

const POLL_MS = 10_000;
/** A run needs a moment to appear after a push. */
const APPEAR_MS = 120_000;

/** Finds a run by its id, or by its workflow. With `wait` it may still have to appear. */
async function findRun(
  host: CodeHost,
  context: CliContext,
  given: string,
  ref: string | undefined,
  wait: boolean,
): Promise<WorkflowRun> {
  if (/^\d+$/.test(given)) {
    return host.readRun(positive(given));
  }
  for (let waited = 0; ; waited += POLL_MS) {
    const run = host.newestRun(given, ref);
    if (run) {
      return run;
    }
    if (!wait || waited >= APPEAR_MS) {
      throw new CliError(`${given} has no run${ref ? ` for ${ref}` : ""}.`);
    }
    await context.sleep(POLL_MS);
  }
}

/** Waits until a run is done. */
async function followRun(
  host: CodeHost,
  context: CliContext,
  run: WorkflowRun,
  minutes: number,
): Promise<WorkflowRun> {
  let now = run;
  for (let waited = 0; now.status !== "completed"; waited += POLL_MS) {
    if (waited >= minutes * 60_000) {
      throw new CliError(`${run.url} did not finish in ${String(minutes)} minutes.`);
    }
    context.progress?.(`${now.status}: ${now.url}`);
    await context.sleep(POLL_MS);
    now = host.readRun(run.id);
  }
  return now;
}

const isGreen = ({ conclusion }: WorkflowRun): boolean => conclusion === "success";
const describeRun = (run: WorkflowRun): Pick<CommandResult, "data" | "text"> => ({
  data: {
    id: run.id,
    title: run.title,
    ref: run.ref,
    status: run.status,
    conclusion: run.conclusion,
    url: run.url,
  },
  text: [`${run.conclusion ?? run.status}: ${run.title} ${run.url}`],
});

/** `vk gh:run:watch` */
export async function runWatch(
  given: string,
  ref: string | undefined,
  { minutes }: { minutes: string },
  context: CliContext,
): Promise<CommandResult> {
  const limit = positive(minutes);
  const host = openHost(context);
  const run = await followRun(host, context, await findRun(host, context, given, ref, true), limit);
  return { ...describeRun(run), exitCode: isGreen(run) ? 0 : 1 };
}

/** `vk gh:run:logs`: the logs go to stderr, like all logs. */
export async function runLogs(
  given: string,
  ref: string | undefined,
  { all = false }: { all?: boolean },
  context: CliContext,
): Promise<CommandResult> {
  const host = openHost(context);
  const run = await findRun(host, context, given, ref, false);
  if (!host.showLogs(run.id, all)) {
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
  const host = openHost(context);
  const run = await findRun(host, context, given, ref, false);
  const { data } = describeRun(run);
  const plan = [
    `run ${all ? "every job" : "the failed jobs"} of ${run.url} again`,
    ...(watch ? ["wait for the result"] : []),
  ];
  return perform(plan, data, context, options, confirm, async () => {
    host.rerun(run.id, all);
    if (!watch) {
      return { data: {}, text: [`Started ${run.url} again`] };
    }
    // Right after the start, GitHub still shows the old result.
    await context.sleep(POLL_MS);
    const done = await followRun(host, context, host.readRun(run.id), limit);
    return { ...describeRun(done), exitCode: isGreen(done) ? 0 : 1 };
  });
}

/** `vk gh:release:status` */
export async function releaseStatus(
  given: string | undefined,
  { watch = false, workflow, minutes }: { watch?: boolean; workflow: string; minutes: string },
  context: CliContext,
): Promise<CommandResult> {
  const limit = positive(minutes);
  const host = openHost(context);
  const root = findRepoRoot(context.cwd);
  const pkg = readJson(path.join(root, "package.json"));
  const version = isRecord(pkg) && typeof pkg.version === "string" ? pkg.version : null;
  const prefix = loadConfig(root).config?.gitFlow.tagPrefix ?? "v";
  const tag = given ?? (version ? prefix + version : null);
  if (!tag) {
    throw new CliError("Pass the tag of the release, because package.json has no version.");
  }
  let run = watch
    ? await findRun(host, context, workflow, tag, true)
    : host.newestRun(workflow, tag);
  if (watch && run) {
    run = await followRun(host, context, run, limit);
  }
  const url = host.releaseUrl(tag);
  const wantsImage = existsSync(path.join(root, "Dockerfile"));
  const image = wantsImage ? host.hasImage([tag, tag.replace(prefix, "")]) : null;
  const done = run?.status === "completed";
  const green = run !== null && isGreen(run);
  const ok = green && url !== null && image !== false;
  return {
    data: { tag, run: run && describeRun(run).data, release: url, image },
    text: [
      run ? `Workflow: ${run.conclusion ?? run.status} ${run.url}` : `Workflow: no run for ${tag}`,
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
