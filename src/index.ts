// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Library entry of `@itsaorg/vishwakarma`.
 *
 * @packageDocumentation
 */
export { CliError } from "./cli/cli-error.js";
export { ExitCode } from "./cli/exit-code.js";
export { loadConfig, parseConfig } from "./config/load.js";
export { buildJsonSchema, devenvConfigSchema, SCHEMA_URL } from "./config/schema.js";
export { profileHardware } from "./hardware/profile.js";
export { canRunOnCpu, modelTier } from "./hardware/tiers.js";
export { detectMode, parseGithubRemote } from "./mode/detect.js";
export type {
  CliContext,
  ConfigSource,
  DevenvConfig,
  Exec,
  ExecResult,
  Gpu,
  HardwareProfile,
  LoadedConfig,
  ModelStore,
  ModelTier,
  ModeResult,
  RepoMode,
} from "./types/index.js";
