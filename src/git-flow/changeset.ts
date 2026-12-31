// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { FlowBranch, FlowContext } from "../types/index.js";

/** Whether a file in `.changeset` is a note about a change. */
export const isChangeset = (file: string): boolean =>
  file.endsWith(".md") && path.posix.basename(file).toLowerCase() !== "readme.md";

/**
 * In a repo with Changesets, a change needs a note, and a release must have used them all up.
 * It reads the commits of the branch, not the files on disk.
 */
export function assertChangesets(
  { vcs }: FlowContext,
  { branch, name, type }: FlowBranch,
  from: string,
): void {
  if (!vcs.hasFile(branch, ".changeset/config.json")) {
    return;
  }
  if (type !== "release" && type !== "hotfix") {
    if (!vcs.filesChangedIn(".changeset", from, branch).some(isChangeset)) {
      throw new CliError(
        `${branch} has no changeset. Add one with vk changeset:add, or pass --allow-no-changeset.`,
        ExitCode.blocked,
      );
    }
    return;
  }
  if (vcs.listFolder(branch, ".changeset").some(isChangeset)) {
    throw new CliError(
      `${branch} still has changesets. Apply them with: vk changeset:version`,
      ExitCode.blocked,
    );
  }
  const { version } = JSON.parse(vcs.readFile(branch, "package.json")) as {
    version?: string;
  };
  if (version !== name) {
    throw new CliError(
      `package.json on ${branch} has version ${version ?? "(none)"}, not ${name}.`,
      ExitCode.blocked,
    );
  }
}
