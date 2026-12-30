// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { hookInstall, hookRun } from "../commands/hook.js";
import {
  gitCommit,
  gitPull,
  gitSetup,
  gitSetupOutside,
  gitSwitch,
  gitSyncBase,
  gitTagVerify,
  gitTagVersion,
  gitUpstream,
} from "../commands/git.js";
import { backmerge } from "../git-flow/backmerge.js";
import { finishBranch } from "../git-flow/finish.js";
import { publishBranch } from "../git-flow/publish.js";
import { currentBranch, flowBranch, openFlow } from "../git-flow/repo.js";
import { startBranch } from "../git-flow/start.js";
import { clean } from "../tasks/clean.js";
import { listTasks, task } from "../tasks/run.js";
import type {
  CliContext,
  FlowBranch,
  MergeRequest,
  PublishRequest,
  Runner,
} from "../types/index.js";
import { collect } from "./collect.js";
import { askConfirm } from "./prompts.js";

const TASKS = ["setup", "check", "build", "test", "dev"] as const;
const FLOWS = ["feature", "bugfix", "hotfix", "release", "support"] as const;

/** Sends a support branch somewhere else than main. */
const withTarget = (item: FlowBranch, { base }: { base?: string }): FlowBranch =>
  base ? { ...item, target: base } : item;

/** Adds the plain Git commands. */
function addGitCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("git:setup")
    .description("Use the commit template of this repo")
    .action(() =>
      run((options) => gitSetupOutside(context) ?? gitSetup(openFlow(context, options))),
    );
  program
    .command("git:commit")
    .option("-a, --all", "Stage every change first", false)
    .option("-m, --message <text>", "The commit message")
    .option("-F, --file <file>", "File with the commit message")
    .description("Commit, with the hooks of this repo")
    .action((request: { all?: boolean; message?: string; file?: string }) =>
      run((options) => gitCommit(openFlow(context, options), request)),
    );
  program
    .command("git:pull")
    .description("Move this branch forward to origin, without a merge")
    .action(() => run((options) => gitPull(openFlow(context, options))));
  program
    .command("git:switch")
    .argument("<branch>")
    .description("Switch to a local branch")
    .action((branch: string) => run((options) => gitSwitch(openFlow(context, options), branch)));
  program
    .command("git:sync:base")
    .argument("[base]", "develop when left out")
    .description("Merge the base branch from origin into this branch")
    .action((base?: string) => run((options) => gitSyncBase(openFlow(context, options), base)));
  program
    .command("git:upstream:set")
    .argument("[branch]", "The checked-out branch when left out")
    .description("Let a local branch follow the one on origin")
    .action((branch?: string) => run((options) => gitUpstream(openFlow(context, options), branch)));
  program
    .command("git:tag:version")
    .option("--push", "Push the tag, which usually starts a release", false)
    .option("--any-branch", "Also tag outside main", false)
    .description("Tag the version in package.json")
    .action((request: { push?: boolean; anyBranch?: boolean }) =>
      run((options) => gitTagVersion(openFlow(context, options), request, askConfirm)),
    );
  program
    .command("git:tag:verify")
    .argument("[tag]", "GITHUB_REF_NAME when left out")
    .description("Check that a tag matches the version in package.json")
    .action((tag?: string) => run((options) => gitTagVerify(openFlow(context, options), tag)));
}

/** Adds the tasks, the hooks and Git Flow. */
export function addRepoCommands(program: Command, context: CliContext, run: Runner): void {
  for (const name of TASKS) {
    program
      .command(name)
      .description(`Run the ${name} task of this repo`)
      .action(() => run((options) => task(name, context, options)));
  }

  program
    .command("run")
    .argument("[task]", "A name from tasks in vk.json. Without it: list them")
    .argument("[args...]", "Arguments for the last command, after --")
    .description("Run any task of this repo")
    .action((name: string | undefined, args: string[]) =>
      run((options) =>
        name === undefined ? listTasks(context) : task(name, context, options, args),
      ),
    );
  program
    .command("clean")
    .argument("<paths...>")
    .description("Delete build output that Git ignores")
    .action((paths: string[]) => run((options) => clean(paths, context, options)));
  addGitCommands(program, context, run);

  const hook = program.command("hook").description("Guard main and develop, and run repo hooks");
  hook
    .command("install")
    .description("Write the hooks that guard main and develop and run the hooks in vk.json")
    .action(() => run((options) => hookInstall(context, options, askConfirm)));
  hook
    .command("run")
    .argument("<name>", "pre-commit, commit-msg or pre-push")
    .argument("[file]", "The file with the commit message, for commit-msg")
    .description("Run one hook, as Git does")
    .action((name: string, file?: string) =>
      run((options) => hookRun(name, file, context, options)),
    );

  for (const type of FLOWS) {
    const support = type === "support";
    const start = program
      .command(`gf:${type}:start`)
      .argument(type === "hotfix" || type === "release" ? "<version>" : "<name>");
    if (support) {
      start.argument("<from>", "The tag or commit to support, for example v1.2.0");
    }
    start
      .option("--worktree", "Use a new folder outside the repo", false)
      .option("--issue <number>", "The issue. Without it: the number at the start of the name")
      .option("--no-issue", "Start without an issue")
      .description(`Start a ${type} branch`)
      .action((name: string, ...rest: unknown[]) =>
        run((options) => {
          const flow = openFlow(context, options);
          const item = flowBranch(flow, type, name);
          const { worktree, issue, allowOutdated } = start.opts<{
            worktree: boolean;
            issue?: string | boolean;
            allowOutdated?: boolean;
          }>();
          return startBranch(
            flow,
            support ? { ...item, base: String(rest[0]) } : item,
            worktree,
            issue === true ? undefined : issue,
            allowOutdated,
          );
        }),
      );
    if (type === "release") {
      start.option("--allow-outdated", "Start although dependencies are behind");
    }
    const publish = program
      .command(`gf:${type}:publish`)
      .argument("[name]", "The checked-out branch when left out")
      .option("--title <title>", "Title of the pull request")
      .option("--body-file <file>", "File with the text of the pull request")
      .option("--draft", "Open it as a draft")
      .option("--label <label>", "Add a label. Can be repeated", collect)
      .option("--assignee <login>", "Assign somebody. Can be repeated", collect)
      .option("--allow-no-changeset", "Publish a change without a changeset")
      .description(`Push a ${type} branch and open its pull request`)
      .action((name: string | undefined, request: PublishRequest & { base?: string }) =>
        run((options) => {
          const flow = openFlow(context, options);
          return publishBranch(flow, withTarget(currentBranch(flow, type, name), request), request);
        }),
      );
    const finish = program
      .command(`gf:${type}:finish`)
      .argument("[name]", "The checked-out branch when left out")
      .option("--merge", "Merge the pull request first, when it is green and approved")
      .option("--allow-unapproved", "With --merge: go on without an approving review")
      .option("--allow-no-checks", "With --merge: go on when there are no checks")
      .option("--admin", "With --merge: use admin rights to pass the branch rules")
      .description(`Clean up a merged ${type} branch, or merge it when there is no GitHub`)
      .action((name: string | undefined, request: MergeRequest & { base?: string }) =>
        run((options) => {
          const flow = openFlow(context, options);
          const item = withTarget(currentBranch(flow, type, name), request);
          return finishBranch(flow, item, askConfirm, request);
        }),
      );
    if (support) {
      publish.option("--base <branch>", "Where the pull request goes. Without it: main");
      finish.option("--base <branch>", "Where the pull request went. Without it: main");
    }
  }
  program
    .command("gf:release:backmerge")
    .option("--no-merge", "Only open the pull request")
    .option("--admin", "Use admin rights to pass the branch rules", false)
    .description("Bring main back into develop with a pull request")
    .action((request: { merge: boolean; admin: boolean }) =>
      run((options) => backmerge(openFlow(context, options), request, askConfirm)),
    );
}
