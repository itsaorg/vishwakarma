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
