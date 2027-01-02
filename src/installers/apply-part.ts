// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { accessSync, constants, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import { npm, npmRun } from "../npm/client.js";
import { binFolder, ensureOnPath, oldBinFolder } from "../path/ensure.js";
import { assertSpace } from "../provisioner/disk.js";
import { downloadVerified } from "../provisioner/download.js";
import { fetchHttps } from "../provisioner/fetch-https.js";
import { planPackage } from "../provisioner/plan.js";
import { runVendorScript, VENDORS } from "../provisioner/vendor-script.js";
import type { InstallContext, PartResult, ReleaseAsset, ToolPart } from "../types/index.js";
import { findPart, locate, owner } from "./find-part.js";
import { explainWinget, isNetworkFailure, offeredByWinget } from "./winget-failure.js";

const GIB = 1024 ** 3;

const releaseSchema = z.object({
  tag_name: z.string(),
  assets: z.array(
    z.object({
      name: z.string(),
      browser_download_url: z.url(),
      digest: z.string().nullish(),
    }),
  ),
});

/** winget reports "no newer version" as a failure. Signed and unsigned. */
const WINGET_UP_TO_DATE = [-1978335189, 2316632107];

type Outcome = Omit<PartResult, "name">;

/** Runs a command a person can watch, or only shows it with `--dry-run`. */
function execute(
  command: [string, ...string[]],
  { cli, options }: InstallContext,
  done: "installed" | "updated",
): Outcome {
  const detail = command.join(" ");
  if (options.dryRun) {
    return { status: "planned", detail };
  }
  const code = cli.run(command, cli.cwd);
  if (code !== 0) {
    throw new CliError(
      code === null
        ? `${detail} did not start.`
        : `${detail} failed with exit code ${String(code)}.`,
    );
  }
  return { status: done, detail };
}

/** Runs a package manager. winget fails with a bare number, so its reasons are put in words. */
function runManager(
  part: ToolPart,
  command: [string, ...string[]],
  { cli }: InstallContext,
  done: "installed" | "updated",
): Outcome {
  const detail = command.join(" ");
  const isWinget = command[0] === "winget";
  let code = cli.run(command, cli.cwd);
  if (isWinget && isNetworkFailure(code)) {
    cli.progress?.(`The download of ${part.name} stopped. Trying once more...`);
    code = cli.run(command, cli.cwd);
  }
  if (code === 0) {
    return { status: done, detail };
  }
  if (code === null) {
    throw new CliError(`${detail} did not start.`);
  }
  if (isWinget && done === "updated" && WINGET_UP_TO_DATE.includes(code)) {
    // winget gives the same code when it knows a newer version that it cannot install here.
    const offered = offeredByWinget(part, cli);
    return offered === null
      ? { status: "present", detail: "already up to date" }
      : {
          status: "manual",
          detail: `winget has ${offered}, but cannot update this copy, most likely because another installer put it there. Update it from inside the app, or from ${part.page}.`,
        };
  }
  throw new CliError(
    (isWinget ? explainWinget(part, code, cli) : null) ??
      `${detail} failed with exit code ${String(code)}.`,
  );
}

/** Downloads a program from GitHub Releases and checks it against GitHub's own checksum. */
async function fromRelease(
  release: ReleaseAsset,
  file: string,
  context: InstallContext,
  done: "installed" | "updated",
): Promise<Outcome> {
  const { cli, options, freeBytes } = context;
  const folder = binFolder(cli.home);
  const source = `https://api.github.com/repos/${release.repo}/releases/latest`;
  if (options.dryRun) {
    return { status: "planned", detail: `download ${file} from ${source} to ${folder}` };
  }
  const response = await fetchHttps(source, cli.fetch);
  const parsed = releaseSchema.safeParse(await response.json());
  const asset = parsed.data?.assets.find(({ name }) => name === file);
  if (!asset) {
    throw new CliError(`The latest release of ${release.repo} has no ${file}.`);
  }
  const target = await downloadVerified(
    {
      name: cli.platform === "win32" ? `${release.command}.exe` : release.command,
      url: asset.browser_download_url,
      sha256: asset.digest?.replace(/^sha256:/, "") ?? "",
    },
    folder,
    cli.fetch,
    freeBytes(folder),
  );
  ensureOnPath(folder, cli, false);
  // The copy of vk 0.2 could come first on PATH and hide the new one.
  rmSync(path.join(oldBinFolder(cli.home), path.basename(target)), { force: true });
  return { status: done, detail: target };
}

/** Runs `uv`, which must be there by now, and puts its programs on PATH. */
function fromUv(args: string[], context: InstallContext, done: "installed" | "updated"): Outcome {
  const uv = locate(context.cli, "uv") ?? (context.options.dryRun ? "uv" : null);
  if (!uv) {
    throw new CliError("uv was not found. Install it first, or open a new terminal.");
  }
  const outcome = execute([uv, ...args], context, done);
  if (outcome.status !== "planned") {
    ensureOnPath(path.join(context.cli.home, ".local", "bin"), context.cli, false);
  }
  return outcome;
}

/** Whether this person may write to the folder that npm keeps global packages in. */
export function mayInstallGlobally(cli: InstallContext["cli"]): boolean {
  const prefix = npm(cli, cli.cwd, ["prefix", "--global"]).stdout.trim();
  const folder = [path.join(prefix, "lib", "node_modules"), prefix].find((item) =>
    existsSync(item),
  );
  if (cli.platform === "win32" || !prefix || !folder) {
    return true;
  }
  try {
    accessSync(folder, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Installs a package for the whole machine. npm also uses this to update one. */
function fromNpm(
  name: string,
  { cli, options }: InstallContext,
  done: "installed" | "updated",
): Outcome {
  // npm trusts its copy of the registry for some minutes, which can hide a new version.
  const args = ["install", "--global", "--prefer-online", `${name}@latest`];
  const detail = `npm ${args.join(" ")}`;
  if (options.dryRun) {
    return { status: "planned", detail };
  }
  if (!mayInstallGlobally(cli)) {
    return { status: "manual", detail: `npm needs admin rights here. Run: sudo ${detail}` };
  }
  npmRun(cli, cli.cwd, args);
  return { status: done, detail };
}

/** Opens a page in the browser of a person who is there to use it. */
function openPage(page: string, { cli, options }: InstallContext): void {
  if (!cli.interactive || options.json || options.dryRun) {
    return;
  }
  const openers: Partial<Record<NodeJS.Platform, [string, ...string[]]>> = {
    win32: ["rundll32.exe", "url.dll,FileProtocolHandler"],
    darwin: ["open"],
  };
  cli.run([...(openers[cli.platform] ?? ["xdg-open"]), page], cli.cwd);
}

/** Installs one program: package manager, then verified download, vendor script or uv. */
async function tryInstall(part: ToolPart, context: InstallContext): Promise<Outcome> {
  const { cli, options, confirm, freeBytes, arch } = context;
  const plan = planPackage(part.packages ?? {}, "install", cli);
  const file = part.release?.file(cli.platform, arch);
  // Not every vendor has a script for every system.
  const script = part.vendor && VENDORS[part.vendor][cli.platform === "win32" ? "ps1" : "sh"];
  if (plan || file || script || part.uv) {
    assertSpace(part.sizeBytes ?? GIB, cli.home, freeBytes(cli.home));
  }
  if (plan) {
    const extra = plan.manager === "winget" ? (part.wingetArgs ?? []) : [];
    const command: [string, ...string[]] = [...plan.command, ...extra];
    return options.dryRun
      ? { status: "planned", detail: command.join(" ") }
      : runManager(part, command, context, "installed");
  }
  if (part.release && file) {
    return fromRelease(part.release, file, context, "installed");
  }
  if (part.vendor && script) {
    const { url, ran } = await runVendorScript(part.vendor, cli, options, confirm);
    if (options.dryRun) {
      return { status: "planned", detail: `run ${url}` };
    }
    return ran
      ? { status: "installed", detail: url }
      : { status: "manual", detail: `You chose not to run ${url}.` };
  }
  if (part.npm) {
    return fromNpm(part.npm, context, "installed");
  }
  if (part.uv) {
    return fromUv(part.uv.install, context, "installed");
  }
  if (part.openPage) {
    openPage(part.page, context);
  }
  return { status: "manual", detail: `Get it from ${part.page}, then run this command again.` };
}

/** Updates one program the same way it was installed. */
async function tryUpdate(part: ToolPart, context: InstallContext): Promise<Outcome> {
  const { cli, arch } = context;
  const manager = owner(part, cli);
  const plan = manager && planPackage({ [manager]: part.packages?.[manager] ?? "" }, "update", cli);
  if (plan) {
    return context.options.dryRun
      ? { status: "planned", detail: plan.command.join(" ") }
      : runManager(part, plan.command, context, "updated");
  }
  if (part.selfUpdate) {
    const [command, ...args] = part.selfUpdate;
    return execute([locate(cli, command) ?? command, ...args], context, "updated");
  }
  const file = part.release?.file(cli.platform, arch);
  const folders = [binFolder(cli.home), oldBinFolder(cli.home)];
  const found = findPart(part, cli);
  if (part.release && file && folders.some((folder) => found?.startsWith(folder))) {
    return fromRelease(part.release, file, context, "updated");
  }
  if (part.npm) {
    return fromNpm(part.npm, context, "updated");
  }
  // Without uv, somebody installed it another way, such as the Python of the system.
  if (part.uv && locate(cli, "uv")) {
    return fromUv(part.uv.update, context, "updated");
  }
  return { status: "manual", detail: `Update it from inside the app, or from ${part.page}.` };
}

/** Installs or updates one program. A failure is reported, so the other programs still run. */
export async function applyPart(
  part: ToolPart,
  action: "install" | "update",
  context: InstallContext,
): Promise<PartResult> {
  const { name } = part;
  const found = findPart(part, context.cli);
  if (action === "install" && found) {
    return { name, status: "present", detail: found };
  }
  if (action === "update" && !found) {
    return { name, status: "missing", detail: "not installed" };
  }
  try {
    const outcome = await (action === "install" ? tryInstall : tryUpdate)(part, context);
    if (outcome.status === "installed" && !findPart(part, context.cli)) {
      outcome.detail += " (open a new terminal to use it)";
    }
    return { name, ...outcome };
  } catch (error) {
    return {
      name,
      status: "failed",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
