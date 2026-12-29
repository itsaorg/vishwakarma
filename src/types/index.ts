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
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** What a command returns: data for `--json`, and lines for people. */
export interface CommandResult {
  data: Record<string, unknown>;
  text: string[];
  warnings?: string[];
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
