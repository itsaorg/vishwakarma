// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { perform, type Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import { openGithub } from "../github/client.js";
import { distTag, npm, npmRun, npmUser, openPackage, publishedVersions } from "../npm/client.js";
import { outdated } from "../npm/outdated.js";
import { runCommands } from "../tasks/run.js";
import type { CliContext, CommandResult, GlobalOptions, NpmPackage } from "../types/index.js";
import { isRecord } from "../util/read-json.js";

const POLL_MS = 10_000;
/** A new package can take a few minutes to appear. */
const APPEAR_MS = 300_000;

/** `vk npm:deps:add`, `remove` and `update`. */
export function depsChange(
  verb: "install" | "uninstall" | "update",
  names: string[],
  { dev = false }: { dev?: boolean },
  context: CliContext,
  options: GlobalOptions,
): CommandResult {
  const { root } = openPackage(context);
  const odd = names.find((name) => name.startsWith("-"));
  if (odd) {
    throw new CliError(`"${odd}" is not a package.`);
  }
  const args = [verb, "--save", ...(dev ? ["--save-dev"] : []), ...names];
  if (!options.dryRun) {
    npmRun(context, root, args);
  }
  const line = `npm ${args.join(" ")}`;
  return {
    data: { command: line, packages: names, dryRun: options.dryRun },
    text: [options.dryRun ? `Would run: ${line}` : "The dependencies are changed."],
  };
}

/** `vk npm:deps:outdated` */
export function depsOutdated({ strict = false }, context: CliContext): CommandResult {
  const { root } = openPackage(context);
  const packages = outdated(context, root);
  const debt = packages.filter((item) => item.debt);
  return {
    data: { packages },
    text: packages.length
      ? packages.map(
          ({ name, current, wanted, latest, debt: due }) =>
            `${name}: ${current ?? "missing"}, wanted ${wanted}, latest ${latest}${due ? "" : " (skipped in dependabot.yml)"}`,
        )
      : ["Every dependency is up to date."],
    exitCode: strict && debt.length > 0 ? 1 : 0,
  };
}

/** `vk npm:list-published-versions` */
export function publishedList(given: string | undefined, context: CliContext): CommandResult {
  const pkg = openPackage(context);
  const name = given ?? pkg.name;
  const versions = publishedVersions(pkg, name);
  return {
    data: { name, versions },
    text: versions.length ? versions : [`${name} is not on npm.`],
  };
}

/** `vk npm:resolve-publish-dist-tag` */
export function publishTag(given: string | undefined, context: CliContext): CommandResult {
  const pkg = openPackage(context);
  const version = given ?? pkg.version;
  const result = distTag(version, publishedVersions(pkg, pkg.name), context.env);
  return {
    data: { name: pkg.name, version, ...result },
    text: [`${version} gets the tag ${result.tag}: ${result.reason}.`],
  };
}

const packSchema = z.array(z.object({ files: z.array(z.object({ path: z.string() })) }));

/** Every file that package.json promises to the people who install it. */
function promised(value: unknown): string[] {
  if (typeof value === "string") {
    return value.includes("*") ? [] : [value.replace(/^\.\//, "")];
  }
  return isRecord(value) ? Object.values(value).flatMap(promised) : [];
}

/** Tells whether `main` names a file of a dependency, as `expo-router/entry` does in Expo apps. */
function mainIsElsewhere({ main, ...manifest }: NpmPackage["manifest"]): boolean {
  const name = typeof main === "string" && /^(?:@[^/]+\/)?[^@./][^/]*/.exec(main)?.[0];
  const groups = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
  return groups.some((group) => {
    const found = manifest[group];
    return typeof name === "string" && isRecord(found) && Object.hasOwn(found, name);
  });
}

/** `vk npm:pack:smoke`: looks into the package without publishing it. */
export function packSmoke(context: CliContext): CommandResult {
  const { root, manifest } = openPackage(context);
  const args = ["pack", "--dry-run", "--json", "--ignore-scripts"];
  const { code, stdout, stderr } = npm(context, root, args);
  if (code !== 0) {
    throw new CliError(`npm pack failed: ${stderr.trim()}`);
  }
  // Some npm versions answer with a list, others with an object keyed by package name.
  const raw: unknown = JSON.parse(stdout);
  const list = Array.isArray(raw) ? raw : Object.values(isRecord(raw) ? raw : {});
  const files = packSchema.parse(list).flatMap((item) => item.files.map((file) => file.path));
  const { main, types, bin, exports } = manifest;
  const own = [mainIsElsewhere(manifest) ? null : main, types, bin, exports];
  const missing = [...new Set(own.flatMap(promised))].filter(
    (file) => !files.some((name) => name === file || name.startsWith(`${file}/`)),
  );
  const secret = files.filter(
    (file) =>
      /(?:^|\/)(?:\.env(?!\.example$)(?:\..*)?|\.npmrc|id_[a-z0-9]+|.*\.pem)$/.test(file) ||
      /(?:^|\/)(?:node_modules|\.git)\//.test(file),
  );
  const problems = [
    ...missing.map((file) => `${file} is in package.json but not in the package.`),
    ...secret.map((file) => `${file} must not be in the package.`),
  ];
  return {
    data: { files, missing, secret },
    text: problems.length ? problems : [`The package has ${String(files.length)} good files.`],
    exitCode: problems.length ? 1 : 0,
  };
}

/** Stops early when npm would only refuse the change after a long wait. */
function assertSignedIn({ context, root }: NpmPackage): void {
  if (npmUser(context, root) === null) {
    throw new CliError("Nobody is signed in to npm. Run: npm login");
  }
}

/** Refuses a package that says it must stay private. */
function assertPublic({ name, manifest }: NpmPackage): void {
  if (manifest.private === true) {
    throw new CliError(`${name} is private in package.json.`, ExitCode.blocked);
  }
}

/** `vk npm:publish:worker`, and `vk npm:release` with `build`. */
export async function publish(
  { build }: { build: boolean },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const pkg = openPackage(context);
  const { root, name, version } = pkg;
  assertPublic(pkg);
  const published = publishedVersions(pkg, name);
  if (published.includes(version)) {
    return {
      data: { name, version, published: false },
      text: [`${name}@${version} is already on npm.`],
    };
  }
  const { tag } = distTag(version, published, context.env);
  const commands = build ? (loadConfig(root).config?.tasks.build ?? []) : [];
  // GitHub Actions signs in with its own identity, and npm shows where the package was built.
  const inActions = context.env.GITHUB_ACTIONS === "true";
  const plan = [
    ...(commands.length ? ["run the build task"] : []),
    `publish ${name}@${version} to npm as ${tag}`,
  ];
  return perform(plan, { name, version, tag }, context, options, confirm, () => {
    if (!inActions) {
      assertSignedIn(pkg);
    }
    runCommands(commands, root, context);
    const extra = inActions ? ["--provenance"] : [];
    npmRun(context, root, ["publish", "--access", "public", "--tag", tag, ...extra]);
    return { data: { published: true }, text: [`Published ${name}@${version} as ${tag}.`] };
  });
}

/** `vk npm:publish:local`: reserves the name with an empty package. */
export async function reserve(
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const pkg = openPackage(context);
  const { root, name, manifest } = pkg;
  assertPublic(pkg);
  if (publishedVersions(pkg, name).length > 0) {
    return { data: { name, published: false }, text: [`${name} is already on npm.`] };
  }
  const plan = [`publish an empty ${name}@0.0.0 to npm to reserve the name`];
  return perform(plan, { name, version: "0.0.0" }, context, options, confirm, async () => {
    assertSignedIn(pkg);
    // The placeholder has its own folder, so nothing from the repo can slip into it.
    const folder = mkdtempSync(path.join(tmpdir(), "vk-reserve-"));
    try {
      const { description, license, repository } = manifest;
      const placeholder = { name, version: "0.0.0", description, license, repository };
      writeFileSync(path.join(folder, "package.json"), JSON.stringify(placeholder, null, 2));
      const readme = `# ${name}\n\nThis version only reserves the name. The first release follows.\n`;
      writeFileSync(path.join(folder, "README.md"), readme);
      npmRun(context, root, ["publish", folder, "--access", "public"]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    for (let waited = 0; waited < APPEAR_MS; waited += POLL_MS) {
      if (publishedVersions(pkg, name).length > 0) {
        return { data: { published: true }, text: [`Reserved ${name}. Next: vk npm:trust`] };
      }
      await context.sleep(POLL_MS);
    }
    return {
      data: { published: true },
      text: [`Published ${name}@0.0.0.`],
      warnings: [`npm does not show it yet. Look at https://www.npmjs.com/package/${name}`],
    };
  });
}

/** `vk npm:deprecate:reservation`: tells people who install a placeholder to use a release. */
export async function deprecate(
  given: string[],
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const odd = given.find((version) => !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version));
  if (odd !== undefined) {
    throw new CliError(`"${odd}" is not a version.`);
  }
  const pkg = openPackage(context);
  const { root, name } = pkg;
  const versions = [...new Set(given.length > 0 ? given : ["0.0.0", "0.0.0-stage"])];
  const view = (...args: string[]): string => {
    const { code, stdout, stderr } = npm(context, root, ["view", ...args]);
    if (code !== 0) {
      throw new CliError(`npm could not look for ${name}: ${stderr.trim()}`);
    }
    return stdout.trim();
  };
  const latest = view(name, "dist-tags.latest");
  if (!latest || versions.includes(latest)) {
    throw new CliError(
      `The latest version of ${name} is ${latest || "unknown"}. Publish a release first.`,
      ExitCode.blocked,
    );
  }
  const published = publishedVersions(pkg, name);
  const targets = versions.filter(
    (version) => published.includes(version) && !view(`${name}@${version}`, "deprecated"),
  );
  if (targets.length === 0) {
    return { data: { name, versions: [] }, text: ["There is nothing to deprecate."] };
  }
  const reason = `This version only reserved the name. Install ${latest} or later.`;
  const plan = targets.map((version) => `deprecate ${name}@${version} on npm`);
  return perform(plan, { name, versions: targets, reason }, context, options, confirm, () => {
    assertSignedIn(pkg);
    for (const version of targets) {
      npmRun(context, root, ["deprecate", `${name}@${version}`, reason]);
    }
    return {};
  });
}

/** `vk npm:trust`: lets a GitHub workflow publish without a token. */
export function trust(
  { workflow }: { workflow: string },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  const pkg = openPackage(context);
  const { owner, repo } = openGithub(context);
  const { name, root } = pkg;
  const from = `${owner}/${repo}`;
  const plan = [`let ${workflow} in ${from} publish ${name} to npm`];
  return perform(plan, { name, repo: from, workflow }, context, options, confirm, () => {
    assertSignedIn(pkg);
    const args = ["trust", "github", name, "--file", workflow, "--repo", from];
    npmRun(context, root, [...args, "--allow-publish", "-y"]);
    return { data: {}, text: [`Check it at https://www.npmjs.com/package/${name}/access`] };
  });
}
