// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, CommandResult, GlobalOptions } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

const isOutside = (relative: string): boolean =>
  relative.split(path.sep)[0] === ".." || path.isAbsolute(relative);

/** Checks one path and returns it relative to the repo. Only output that Git ignores may go. */
function checkPath(given: string, root: string, context: CliContext): string {
  const target = path.resolve(context.cwd, given);
  const relative = path.relative(root, target);
  if (relative === "" || isOutside(relative)) {
    throw new CliError(`${given} is not inside this repo.`, ExitCode.blocked);
  }
  if (relative.split(path.sep)[0]?.toLowerCase() === ".git") {
    throw new CliError("vk does not delete anything in .git.", ExitCode.blocked);
  }
  if (!existsSync(target)) {
    return relative;
  }
  const parent = realpathSync.native(path.dirname(target));
  if (isOutside(path.relative(realpathSync.native(root), parent))) {
    throw new CliError(`${given} leads out of this repo through a link.`, ExitCode.blocked);
  }
  const git = (...args: string[]) => context.exec("git", [...args, "--", relative], root);
  const tracked = git("ls-files");
  if (tracked.code !== 0 || tracked.stdout.trim()) {
    throw new CliError(`${given} holds files that Git tracks.`, ExitCode.blocked);
  }
  if (git("check-ignore", "-q").code !== 0) {
    throw new CliError(
      `${given} is not in .gitignore, so it may hold work that is not committed yet.`,
      ExitCode.blocked,
    );
  }
  return relative;
}

/** `vk clean`: deletes build output. Every path is checked before the first one goes. */
export function clean(paths: string[], context: CliContext, options: GlobalOptions): CommandResult {
  const root = findRepoRoot(context.cwd);
  const found = paths
    .map((given) => checkPath(given, root, context))
    .filter((relative) => existsSync(path.join(root, relative)));
  if (!options.dryRun) {
    for (const relative of found) {
      rmSync(path.join(root, relative), { recursive: true, force: true, maxRetries: 3 });
    }
  }
  const verb = options.dryRun ? "Would remove" : "Removed";
  return {
    data: { removed: found.map((item) => item.replaceAll("\\", "/")), dryRun: options.dryRun },
    text: found.length > 0 ? found.map((item) => `${verb} ${item}`) : ["Nothing to remove."],
  };
}
