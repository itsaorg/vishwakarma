// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { hookInstall, hookRun } from "../commands/hook.js";
import { finishBranch } from "../git-flow/finish.js";
import { publishBranch } from "../git-flow/publish.js";
import { currentBranch, flowBranch, openFlow } from "../git-flow/repo.js";
import { startBranch } from "../git-flow/start.js";
import { task } from "../tasks/run.js";
import type { CliContext, Runner } from "../types/index.js";
import { askConfirm } from "./prompts.js";

const TASKS = ["setup", "check", "build", "test", "dev"] as const;
const FLOWS = ["feature", "bugfix", "hotfix", "release"] as const;

/** Adds the tasks, the hooks and Git Flow. */
export function addRepoCommands(program: Command, context: CliContext, run: Runner): void {
  for (const name of TASKS) {
    program
      .command(name)
      .description(`Run the ${name} task of this repo`)
      .action(() => run((options) => task(name, context, options)));
  }

  const hook = program.command("hook").description("Guard main and develop, and run repo hooks");
  hook
    .command("install")
    .description("Write the pre-commit and pre-push hooks")
    .action(() => run((options) => hookInstall(context, options, askConfirm)));
  hook
    .command("run")
    .argument("<name>", "pre-commit or pre-push")
    .description("Run one hook, as Git does")
    .action((name: string) => run((options) => hookRun(name, context, options)));

  for (const type of FLOWS) {
    const label = type === "hotfix" || type === "release" ? "<version>" : "<name>";
    program
      .command(`gf:${type}:start`)
      .argument(label)
      .option("--worktree", "Use a new folder outside the repo", false)
      .description(`Start a ${type} branch`)
      .action((name: string, { worktree }: { worktree: boolean }) =>
        run((options) => {
          const flow = openFlow(context, options);
          return startBranch(flow, flowBranch(flow, type, name), worktree);
        }),
      );
    program
      .command(`gf:${type}:publish`)
      .argument("[name]", "The checked-out branch when left out")
      .option("--title <title>", "Title of the pull request")
      .option("--body-file <file>", "File with the text of the pull request")
      .option("--draft", "Open it as a draft")
      .description(`Push a ${type} branch and open its pull request`)
      .action(
        (
          name: string | undefined,
          request: { title?: string; bodyFile?: string; draft?: boolean },
        ) =>
          run((options) => {
            const flow = openFlow(context, options);
            return publishBranch(flow, currentBranch(flow, type, name), request);
          }),
      );
    program
      .command(`gf:${type}:finish`)
      .argument("[name]", "The checked-out branch when left out")
      .description(`Clean up a merged ${type} branch, or merge it when there is no GitHub`)
      .action((name: string | undefined) =>
        run((options) => {
          const flow = openFlow(context, options);
          return finishBranch(flow, currentBranch(flow, type, name), askConfirm);
        }),
      );
  }
}
