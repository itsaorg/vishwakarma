// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { prettifyChangelog, releaseNotes } from "../changeset/changelog.js";
import { buildNote, noteProblems, SECTIONS } from "../changeset/note.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { isChangeset } from "../git-flow/changeset.js";
import { assertClean, git, openFlow } from "../git-flow/repo.js";
import { npmRun, openPackage } from "../npm/client.js";
import type {
  ChangesetRequest,
  CliContext,
  CommandResult,
  FlowContext,
  FlowType,
  GlobalOptions,
} from "../types/index.js";
import { readText } from "../util/arguments.js";

type Ask = (message: string, fallback: string) => Promise<string>;

const BUMPS = ["patch", "minor", "major"];

/** Refuses a branch where the command would do harm. */
function assertBranch(flow: FlowContext, types: FlowType[], what: string): string {
  const branch = git(flow, ["branch", "--show-current"]);
  if (!types.some((type) => branch.startsWith(flow.config.prefixes[type]))) {
    throw new CliError(
      `${what} works on ${types.join(", ")} branches, not on ${branch || "a detached commit"}.`,
      ExitCode.blocked,
    );
  }
  return branch;
}

/** Starts the Changesets of the repo, where a person can watch it. */
function changesets(flow: FlowContext, args: string[]): void {
  const bin = path.join(flow.root, "node_modules", "@changesets", "cli", "bin.js");
  if (!existsSync(bin)) {
    throw new CliError("This repo has no @changesets/cli. Run: vk setup");
  }
  const code = flow.cli.run([process.execPath, bin, ...args], flow.root);
  if (code !== 0) {
    throw new CliError(`changeset ${args[0] ?? ""} failed with exit code ${String(code)}.`);
  }
}

const pending = (root: string): string[] => {
  const folder = path.join(root, ".changeset");
  return existsSync(folder) ? readdirSync(folder).filter(isChangeset) : [];
};

/** The changesets that would look plain in the changelog, each with the reason. */
const plainNotes = (root: string, files: string[]): string[] =>
  files.flatMap((file) => {
    const problems = noteProblems(readFileSync(path.join(root, ".changeset", file), "utf8"));
    return problems.length > 0 ? [`.changeset/${file}: ${problems.join(", ")}.`] : [];
  });

/** Tidies every changelog that Changesets just wrote. */
function tidyChangelogs(flow: FlowContext): void {
  const args = ["ls-files", "--modified", "--others", "--exclude-standard", "-z"];
  const files = git(flow, [...args, "--", ":(glob)**/CHANGELOG.md"])
    .split("\0")
    .filter(Boolean);
  for (const file of new Set(files)) {
    const full = path.join(flow.root, file);
    writeFileSync(full, prettifyChangelog(readFileSync(full, "utf8")));
  }
}

/** Asks a person for everything a changeset needs. */
async function askNote(ask: Ask, packages: string[]): Promise<ChangesetRequest> {
  const bump = await ask(
    `How big is the change for ${packages.join(", ")}? (${BUMPS.join(", ")})`,
    "patch",
  );
  const request: ChangesetRequest = { bump, summary: await ask("What changed, in one line?", "") };
  for (const { key, emoji, title } of SECTIONS) {
    const points: string[] = [];
    for (;;) {
      const point = (await ask(`${emoji} ${title}: one point, or Enter to go on`, "")).trim();
      if (!point) {
        break;
      }
      points.push(point);
    }
    request[key] = points;
  }
  return request;
}

/** `vk changeset:add`: writes the note, and asks for its parts when nothing was given. */
export async function changesetAdd(
  given: ChangesetRequest,
  context: CliContext,
  options: GlobalOptions,
  ask: Ask,
): Promise<CommandResult> {
  const flow = openFlow(context, options);
  const branch = assertBranch(flow, ["feature", "bugfix", "hotfix", "support"], "changeset:add");
  const folder = path.join(flow.root, ".changeset");
  if (!existsSync(path.join(folder, "config.json"))) {
    throw new CliError("This repo does not use Changesets: .changeset/config.json is missing.");
  }
  const packages = given.package ?? [openPackage(context).name];
  let request = given;
  if (!given.bump && !given.summary && !given.bodyFile) {
    if (!context.interactive || options.json) {
      throw new CliError("Pass --bump and --summary with points, or --bump and --body-file.");
    }
    request = await askNote(ask, packages);
  }
  const { bump, summary, bodyFile, diagramFile } = request;
  if (!bump || !BUMPS.includes(bump)) {
    throw new CliError(`Pass --bump with one of: ${BUMPS.join(", ")}.`);
  }
  if (Boolean(summary?.trim()) === Boolean(bodyFile)) {
    throw new CliError("Pass either --summary or --body-file.");
  }
  const text = bodyFile
    ? readText(context, bodyFile).trim()
    : buildNote(request, diagramFile && readText(context, diagramFile));
  const problems = noteProblems(text);
  if (problems.length > 0) {
    const how = bodyFile ? "" : ` Pass ${SECTIONS.map(({ key }) => `--${key}`).join(", ")}.`;
    throw new CliError(`The changeset is too plain: ${problems.join(", ")}.${how}`);
  }
  const stem = branch.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();
  let name = `${stem}.md`;
  for (let count = 2; existsSync(path.join(folder, name)); count++) {
    name = `${stem}-${String(count)}.md`;
  }
  const lines = packages.map((item) => `${JSON.stringify(item)}: ${bump}`);
  if (!options.dryRun) {
    writeFileSync(path.join(folder, name), `---\n${lines.join("\n")}\n---\n\n${text}\n`);
  }
  const file = `.changeset/${name}`;
  return {
    data: { file, bump, packages, note: text, dryRun: options.dryRun },
    text: options.dryRun ? [`Would write ${file}`, "", text] : [`Wrote ${file}`],
  };
}

/** `vk changeset:status` */
export function changesetStatus(context: CliContext, options: GlobalOptions): CommandResult {
  const flow = openFlow(context, options);
  const files = pending(flow.root);
  if (files.length > 0) {
    changesets(flow, ["status", "--verbose"]);
  }
  return {
    data: { pending: files },
    text: files.length ? files : ["There are no changesets."],
    warnings: plainNotes(flow.root, files),
  };
}

/** `vk changeset:version`: turns the notes into a version and a changelog. */
export function changesetVersion(
  { allowPlain = false }: { allowPlain?: boolean },
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const flow = openFlow(context, options);
  const branch = assertBranch(flow, ["release", "hotfix"], "changeset:version");
  assertClean(flow, flow.root);
  const files = pending(flow.root);
  const plain = allowPlain ? [] : plainNotes(flow.root, files);
  if (plain.length > 0) {
    throw new CliError(
      `Make these changesets pretty first, or pass --allow-plain: ${plain.join(" ")}`,
      ExitCode.blocked,
    );
  }
  if (!options.dryRun) {
    changesets(flow, ["version"]);
    tidyChangelogs(flow);
    if (existsSync(path.join(flow.root, "package-lock.json"))) {
      // Changesets leaves the old version in the lockfile.
      npmRun(context, flow.root, ["install", "--package-lock-only", "--ignore-scripts"]);
    }
  }
  const { version } = openPackage(context);
  const type = branch.startsWith(flow.config.prefixes.release) ? "release" : "hotfix";
  const wanted = branch.slice(flow.config.prefixes[type].length);
  return {
    data: { version, used: files, dryRun: options.dryRun },
    text: options.dryRun
      ? files.map((file) => `Would use ${file}`)
      : [`The version is ${version}.`],
    warnings:
      options.dryRun || version === wanted
        ? []
        : [`The branch is named ${wanted}, but the version is ${version}.`],
  };
}

/** `vk changeset:notes`: the changelog text of one version, for its GitHub Release page. */
export function changesetNotes(
  given: string | undefined,
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const flow = openFlow(context, options);
  const prefix = flow.config.tagPrefix;
  const wanted = given ?? openPackage(context).version;
  const version = wanted.startsWith(prefix) ? wanted.slice(prefix.length) : wanted;
  const file = path.join(flow.root, "CHANGELOG.md");
  const notes = existsSync(file) ? releaseNotes(readFileSync(file, "utf8"), version) : null;
  if (!notes) {
    throw new CliError(`CHANGELOG.md has no text for ${version}.`);
  }
  return { data: { version, notes }, text: [notes] };
}
