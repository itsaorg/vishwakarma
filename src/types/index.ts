// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { z } from "zod";
import type { devenvConfigSchema } from "../config/schema.js";

/** A validated `devenv.json`, with defaults filled in. */
export type DevenvConfig = z.infer<typeof devenvConfigSchema>;

/** Where a config was read from. */
export type ConfigSource = "devenv.json" | "package.json";

/** The result of looking for a config. */
export interface LoadedConfig {
  /** The config, or null when the repo has none. */
  config: DevenvConfig | null;
  source: ConfigSource | null;
  file: string | null;
  warnings: string[];
}

/** How a repo relates to GitHub. `unknown` means GitHub could not be asked. */
export type RepoMode = "local-only" | "personal" | "organization" | "unknown";

/** The detected mode and what it is based on. */
export interface ModeResult {
  mode: RepoMode;
  basis: "config" | "remote" | "no-github-remote";
  owner: string | null;
  repo: string | null;
  warnings: string[];
}

/** The outcome of one child process. */
export interface ExecResult {
  /** Exit code, or null when the program could not be started. */
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a program without a shell. Tests pass a fake one. */
export type Exec = (file: string, args: string[], cwd: string) => ExecResult;

/** Runs a program a person can watch, and returns its exit code. Null means it did not start. */
export type Run = (command: [string, ...string[]], cwd: string) => number | null;

/** Options every command accepts. */
export interface GlobalOptions {
  yes: boolean;
  json: boolean;
  dryRun: boolean;
  verbose: boolean;
}

/** Everything a command needs from the outside world. */
export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  /** True when a person can answer a prompt. */
  interactive: boolean;
  exec: Exec;
  run: Run;
  fetch: typeof fetch;
  /** The user's home folder. */
  home: string;
  /** True for root on Linux and macOS. */
  isRoot: boolean;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** What a command returns: data for `--json`, and lines for people. */
export interface CommandResult {
  data: Record<string, unknown>;
  text: string[];
  warnings?: string[];
  /** Set when the command worked but found a problem. */
  exitCode?: 0 | 1 | 2;
}

/** An installed copy of this package inside a repo. */
export interface LocalInstall {
  root: string;
  main: string;
  version: string;
}

/** What `vk alias` did, or would do, with the `devenv` command. */
export interface AliasResult {
  status: "installed" | "removed" | "unchanged" | "skipped";
  directory: string | null;
  files: string[];
  reason: string;
}

/** The package managers the provisioner can use. */
export type PackageManagerId = "winget" | "choco" | "scoop" | "pacman" | "brew" | "apt" | "dnf";

/** How to drive one package manager. */
export interface PackageManager {
  id: PackageManagerId;
  platform: NodeJS.Platform;
  /** Whether this manager may install a package with that name. */
  accepts: (name: string) => boolean;
  install: (name: string) => [string, ...string[]];
  update: (name: string) => [string, ...string[]];
  /** Succeeds with some output when this manager installed the package. */
  query: (name: string) => [string, ...string[]];
  needsRoot: boolean;
}

/** The name of one tool in each package manager that has it. */
export type PackageNames = Partial<Record<PackageManagerId, string>>;

/** The command that installs or updates a package. */
export interface PackagePlan {
  manager: PackageManagerId;
  name: string;
  command: [string, ...string[]];
}

/** A file to download, with the checksum it must have. */
export interface DownloadRequest {
  name: string;
  url: string;
  sha256: string;
}

/** Vendors whose install script may run. */
export type VendorId = "claude" | "grok" | "uv" | "rustup";

/** Whether a vendor script ran. */
export interface VendorScriptResult {
  url: string;
  ran: boolean;
}

/** One place where PATH is set, and whether it changed. */
export interface PathChange {
  target: string;
  changed: boolean;
}

/** A graphics card. The size is null when it shares system memory or cannot be read. */
export interface Gpu {
  name: string;
  vramBytes: number | null;
}

/** Free space on one drive. */
export interface DiskSpace {
  mount: string;
  freeBytes: number;
}

/** A folder that holds local models. */
export interface ModelStore {
  id: "ollama" | "huggingface";
  variable: string;
  folder: string;
  freeBytes: number;
}

/** Video memory tier in GB. Zero means CPU only. */
export type ModelTier = 0 | 4 | 8 | 12 | 16 | 24;

/** What the machine has. */
export interface HardwareProfile {
  cpu: { model: string; threads: number };
  ramBytes: number;
  gpus: Gpu[];
  disks: DiskSpace[];
  modelStores: ModelStore[];
  modelTier: ModelTier;
}

/** One `vk doctor` check. */
export interface DoctorCheck {
  id: string;
  state: "ok" | "warn" | "fail";
  detail: string;
  /** What to do about it, or null when nothing is wrong. */
  fix: string | null;
}

/** Groups of installers. Each one is a folder in `src/installers`. */
export type InstallerCategory =
  "vcs" | "runtimes" | "containers" | "ai-agents" | "dev-apps" | "creative" | "data" | "local-ai";

/** A single-file program on GitHub Releases. GitHub publishes the checksum of each file. */
export interface ReleaseAsset {
  repo: string;
  /** Name of the file for a system, or null when there is none. */
  file: (platform: NodeJS.Platform, arch: string) => string | null;
  /** Name of the command it becomes. */
  command: string;
}

/** One program of an installer: how to find it, and every way to get it. */
export interface ToolPart {
  name: string;
  /** Any of these commands proves that it is installed. */
  commands?: string[];
  /** Refuses a command of the same name from somebody else. */
  genuine?: (file: string) => boolean;
  /** Any of these commands proves it by succeeding with some output. */
  probes?: [string, ...string[]][];
  /** Any of these files or folders proves it. `~` and `%NAME%` are filled in. */
  paths?: string[];
  packages?: PackageNames;
  /** Extra arguments for a first install with winget. */
  wingetArgs?: string[];
  release?: ReleaseAsset;
  vendor?: VendorId;
  /** Arguments for `uv` that install and update it. */
  uv?: { install: string[]; update: string[] };
  /** The program's own update command. */
  selfUpdate?: [string, ...string[]];
  /** Where a person gets it when nothing else works. */
  page: string;
  /** Opens the page for a person, because there is no other way to install it. */
  openPage?: boolean;
  /** Rough size on disk, for tools of more than 1 GB. */
  sizeBytes?: number;
}

/** What an installer needs from the command that runs it. */
export interface InstallContext {
  cli: CliContext;
  options: GlobalOptions;
  confirm: (message: string) => Promise<boolean>;
  /** Runtime versions from the config. */
  runtimes: Partial<Record<string, string>>;
  modelTier: ModelTier;
  arch: string;
  freeBytes: (folder: string) => number;
}

/** What happened to one program. */
export interface PartResult {
  name: string;
  status: "present" | "missing" | "installed" | "updated" | "planned" | "manual" | "failed";
  detail: string;
}

/** The facts about one tool. `defineInstaller` turns them into an installer. */
export interface InstallerSpec {
  id: string;
  category: InstallerCategory;
  title: string;
  /** Part of the base set, which installs without being asked for by name. */
  base?: boolean;
  /** Installers that must run first. */
  needs?: string[];
  /** Skipped on a machine below this tier. */
  minTier?: ModelTier;
  parts: (context: InstallContext) => ToolPart[];
  /** What a person should know. Shown once, when the tool is installed. */
  notes?: (context: InstallContext) => string[];
}

/** One tool in the registry. */
export interface Installer extends Omit<InstallerSpec, "parts"> {
  detect: (context: InstallContext) => PartResult[];
  install: (context: InstallContext) => Promise<PartResult[]>;
  update: (context: InstallContext) => Promise<PartResult[]>;
  verify: (context: InstallContext) => PartResult[];
}

/** What happened to one tool. */
export interface InstallerResult {
  id: string;
  status: PartResult["status"] | "skipped";
  parts: PartResult[];
  notes: string[];
}

/** What `vk machine ssh` was asked for. */
export interface SshRequest {
  name?: string | undefined;
  email?: string | undefined;
}

/** One step of `vk machine ssh`. A `manual` step is one only a person can do. */
export interface SshStep {
  id: "key" | "agent" | "git-identity" | "git-signing" | "github-authentication" | "github-signing";
  state: "ok" | "todo" | "done" | "manual" | "failed";
  detail: string;
  /** Commands of a `todo` step, in order. */
  commands: [string, ...string[]][];
}
