// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, HookFile, HookName } from "../types/index.js";
import { isRecord, readJson } from "../util/read-json.js";

export const HOOKS: readonly HookName[] = ["pre-commit", "commit-msg", "pre-push"];

/** The command in a hook file. Only commit-msg passes on what Git gives it: the message file. */
export const hookCommand = (hook: HookName): string =>
  `vk hook run ${hook}${hook === "commit-msg" ? ' "$1"' : ""}`;

/** The hook file for repos without Husky. It fails when `vk` is missing, so the guard holds. */
const shim = (hook: HookName): string => `#!/bin/sh
# Written by vk hook install.
if [ -x ./node_modules/.bin/vk ]; then
  exec ./node_modules/.bin/${hookCommand(hook)}
elif command -v vk >/dev/null 2>&1; then
  exec ${hookCommand(hook)}
fi
echo "vk was not found, so the ${hook} hook could not run. Install @itsaorg/vishwakarma." >&2
exit 1
`;

/** Whether this is a Node repo that uses Husky. */
function usesHusky(root: string): boolean {
  const pkg = readJson(path.join(root, "package.json"));
  const names = isRecord(pkg) ? [pkg.devDependencies, pkg.dependencies] : [];
  return names.some((group) => isRecord(group) && "husky" in group);
}

/** Adds the guard to the top of a Husky hook, because hooks often exit before their last line. */
function huskyHook(current: string, hook: HookName): string {
  const line = `npx --no -- ${hookCommand(hook)} || exit $?\n`;
  const shebang = /^#!.*\n/.exec(current)?.[0] ?? "";
  return `${shebang}${line}${current.slice(shebang.length)}`;
}

/** Works out the hook files, and writes them unless it is a dry run. */
export function installHooks(
  hooks: readonly HookName[],
  root: string,
  context: CliContext,
  dryRun: boolean,
): HookFile[] {
  const husky = usesHusky(root);
  let folder = path.join(root, ".husky");
  if (!husky) {
    const git = (...args: string[]) => context.exec("git", args, root);
    const found = git("rev-parse", "--path-format=absolute", "--git-path", "hooks");
    if (found.code !== 0) {
      throw new CliError("This folder is not a Git repo.");
    }
    if (git("config", "--get", "core.hooksPath").stdout.trim()) {
      throw new CliError("core.hooksPath is set, so these hooks may be shared with other repos.");
    }
    folder = path.normalize(found.stdout.trim());
  }
  return hooks.map((hook) => {
    const file = path.join(folder, hook);
    const current = existsSync(file) ? readFileSync(file, "utf8") : null;
    if (current?.includes(`vk hook run ${hook}`)) {
      return { hook, file, status: "unchanged" };
    }
    if (current !== null && !husky) {
      return { hook, file, status: "kept" };
    }
    if (!dryRun) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, husky ? huskyHook(current ?? "", hook) : shim(hook));
      chmodSync(file, 0o755);
    }
    return { hook, file, status: "installed" };
  });
}
