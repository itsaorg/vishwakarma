// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { cloneRepo } from "../commands/clone.js";
import type { CliContext, Runner } from "../types/index.js";
import { askConfirm } from "./prompts.js";

/** Adds the commands that work before there is a repo. */
export function addVcsCommands(program: Command, context: CliContext, run: Runner): void {
  const vcs = program.command("vcs").description("Get a repo");
  vcs
    .command("clone")
    .argument("<repo>", "A name on GitHub such as acme/app, or an address")
    .argument("[folder]", "Without it: the name of the repo")
    .option("--branch <branch>", "Start on this branch. Without it: develop, when there is one")
    .description("Clone a repo, and set up its branches and hooks")
    .action((source: string, folder: string | undefined, { branch }: { branch?: string }) =>
      run((options) => cloneRepo({ source, folder, branch }, context, options, askConfirm)),
    );
}
