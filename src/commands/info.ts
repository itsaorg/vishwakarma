// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { loadConfig } from "../config/load.js";
import { detectMode } from "../mode/detect.js";
import type { CliContext, CommandResult } from "../types/index.js";
import { ownVersion } from "../util/own-package.js";
import { findRepoRoot } from "../util/repo-root.js";

/** `vk info`: the repo, its mode and where its config comes from. */
export function info(context: CliContext): CommandResult {
  const root = findRepoRoot(context.cwd);
  const loaded = loadConfig(root);
  const mode = detectMode(root, loaded.config, context.exec);
  const slug = mode.owner && mode.repo ? `${mode.owner}/${mode.repo}` : "none";
  return {
    data: {
      version: ownVersion(),
      root,
      config: { source: loaded.source, file: loaded.file, value: loaded.config },
      mode: mode.mode,
      basis: mode.basis,
      owner: mode.owner,
      repo: mode.repo,
    },
    text: [
      `Version  ${ownVersion()}`,
      `Repo     ${root}`,
      `Config   ${loaded.file ?? "none (create one with vk config init)"}`,
      `Mode     ${mode.mode}`,
      `GitHub   ${slug}`,
    ],
    warnings: [...loaded.warnings, ...mode.warnings],
  };
}
