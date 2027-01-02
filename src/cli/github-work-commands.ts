// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { commentCreate, issueCreate, milestoneEnsure } from "../commands/issues.js";
import { issueSeed } from "../commands/issue-seed.js";
import {
  dependabotClose,
  dependabotList,
  dependabotMerge,
  pullAssign,
  pullChecks,
  pullEdit,
  pullList,
  pullReviewMerge,
} from "../commands/pull-requests.js";
import { repoCreate, repoVisibility } from "../commands/repository.js";
import { releaseStatus, runLogs, runRerun, runWatch } from "../commands/runs.js";
import { withGithubAccount } from "../github/account.js";
import type {
  CliContext,
  IssueRequest,
  MilestoneRequest,
  PullFilter,
  Runner,
} from "../types/index.js";
import { collect } from "./collect.js";
import { ACCOUNT_DESCRIPTION } from "./github-commands.js";
import { askConfirm } from "./prompts.js";

const BODY = "File with the text, in Markdown";
const MINUTES = "Stop waiting after this many minutes";

/** Adds the pull request commands. */
function addPullCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("gh:pr:list")
    .option("--assignee <login>", "Only the ones assigned to this person. @me is you")
    .option("--author <login>", "Only the ones this person opened")
    .option("--reviewer <login>", "Only the ones that wait for a review by this person")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("List the open pull requests, with their checks, review and conflicts")
    .action(({ account, ...filter }: PullFilter & { account?: string }) =>
      run(() => pullList(filter, withGithubAccount(context, account))),
    );
  program
    .command("gh:pr:checks")
    .argument("<number>")
    .option("--watch", "Wait until the checks are done", false)
    .option("--minutes <n>", MINUTES, "30")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show the checks of a pull request. Exits with 1 when one failed")
    .action(
      (
        number: string,
        { account, ...request }: { watch?: boolean; minutes: string; account?: string },
      ) => run(() => pullChecks(number, request, withGithubAccount(context, account))),
    );
  program
    .command("gh:pr:edit")
    .argument("<number>")
    .option("--title <title>", "The new title")
    .option("--body-file <file>", BODY)
    .description("Change the title or the text of a pull request")
    .action((number: string, request: { title?: string; bodyFile?: string }) =>
      run((options) => pullEdit(number, request, context, options, askConfirm)),
    );
  program
    .command("gh:pr:assign")
    .argument("<number>")
    .argument("<logins...>")
    .description("Assign people to a pull request or an issue")
    .action((number: string, logins: string[]) =>
      run((options) => pullAssign(number, logins, context, options, askConfirm)),
    );
  program
    .command("gh:pr:review:merge")
    .argument("<number>")
    .requiredOption("--body-file <file>", "File with the review, in Markdown")
    .option("--no-merge", "Only post the review")
    .option("--allow-no-checks", "Go on when there are no checks")
    .option("--admin", "Use admin rights to pass the branch rules")
    .description("Review a green pull request, merge it and finish its branch")
    .action((number: string, request: Parameters<typeof pullReviewMerge>[1]) =>
      run((options) => pullReviewMerge(number, request, context, options, askConfirm)),
    );

  const dependabot = program
    .command("gh:pr:dependabot")
    .description("List, merge or close the pull requests of Dependabot");
  dependabot
    .command("list")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("List the open ones, with their checks")
    .action(({ account }: { account?: string }) =>
      run(() => dependabotList(withGithubAccount(context, account))),
    );
  dependabot
    .command("merge")
    .argument("<number>")
    .option("--minutes <n>", MINUTES, "20")
    .option("--admin", "Use admin rights to pass the branch rules")
    .description("Bring one up to date, wait for its checks and merge it")
    .action((number: string, request: { minutes: string; admin?: boolean }) =>
      run((options) => dependabotMerge(number, request, context, options, askConfirm)),
    );
  dependabot
    .command("close")
    .argument("<number>")
    .requiredOption("--comment-file <file>", "File that says why, in Markdown")
    .description("Say why, then close it and delete its branch")
    .action((number: string, request: { commentFile: string }) =>
      run((options) => dependabotClose(number, request, context, options, askConfirm)),
    );
}

/** Adds the commands for workflow runs and releases. */
function addRunCommands(program: Command, context: CliContext, run: Runner): void {
  const RUN = "The id of a run, or a workflow file such as ci.yml";
  const REF = "With a workflow file: the branch or tag";
  program
    .command("gh:run:watch")
    .argument("<run>", RUN)
    .argument("[ref]", REF)
    .option("--minutes <n>", MINUTES, "60")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Wait for a workflow run. Exits with 1 when it failed")
    .action(
      (
        given: string,
        ref: string | undefined,
        { account, ...request }: { minutes: string; account?: string },
      ) => run(() => runWatch(given, ref, request, withGithubAccount(context, account))),
    );
  program
    .command("gh:run:logs")
    .argument("<run>", RUN)
    .argument("[ref]", REF)
    .option("--all", "Show every step, not only the failed ones", false)
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show the logs of a workflow run")
    .action(
      (
        given: string,
        ref: string | undefined,
        { account, ...request }: { all?: boolean; account?: string },
      ) => run(() => runLogs(given, ref, request, withGithubAccount(context, account))),
    );
  program
    .command("gh:run:rerun")
    .argument("<run>", RUN)
    .argument("[ref]", REF)
    .option("--all", "Run every job again, not only the failed ones", false)
    .option("--no-watch", "Do not wait for the result")
    .option("--minutes <n>", MINUTES, "60")
    .description("Run the failed jobs of a workflow run again")
    .action(
      (
        given: string,
        ref: string | undefined,
        request: { all?: boolean; watch: boolean; minutes: string },
      ) => run((options) => runRerun(given, ref, request, context, options, askConfirm)),
    );
  program
    .command("gh:release:status")
    .argument("[tag]", "The version in package.json when left out")
    .option("--watch", "Wait for the workflow first", false)
    .option("--workflow <file>", "The workflow that releases", "release.yml")
    .option("--minutes <n>", MINUTES, "20")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show the workflow run, the GitHub Release and the image of a tag")
    .action(
      (
        tag: string | undefined,
        {
          account,
          ...request
        }: { watch?: boolean; workflow: string; minutes: string; account?: string },
      ) => run(() => releaseStatus(tag, request, withGithubAccount(context, account))),
    );
}

/** Adds the commands for pull requests, runs, issues, releases and repos. */
export function addGithubWorkCommands(program: Command, context: CliContext, run: Runner): void {
  addPullCommands(program, context, run);
  addRunCommands(program, context, run);
  program
    .command("gh:issue:create")
    .requiredOption("--title <title>", "The title")
    .requiredOption("--body-file <file>", BODY)
    .option("--label <label>", "Add a label. Can be repeated", collect)
    .option("--assignee <login>", "Assign somebody. Can be repeated", collect)
    .option("--milestone <title>", "Add it to a milestone")
    .description("Create an issue, and suggest the name of its branch")
    .action((request: IssueRequest) =>
      run((options) => issueCreate(request, context, options, askConfirm)),
    );
  program
    .command("gh:issue:seed")
    .requiredOption("--dir <folder>", "Folder with one Markdown file for each issue")
    .description("Create issues from files, and put them on the board")
    .action((request: { dir: string }) =>
      run((options) => issueSeed(request, context, options, askConfirm)),
    );
  program
    .command("gh:comment:create")
    .argument("<number>")
    .requiredOption("--body-file <file>", BODY)
    .description("Comment on an issue or a pull request")
    .action((number: string, request: { bodyFile: string }) =>
      run((options) => commentCreate(number, request, context, options, askConfirm)),
    );
  program
    .command("gh:milestone:ensure")
    .argument("<title>")
    .option("--description <text>", "What it is about")
    .option("--due <date>", "The last day, for example 2027-01-31")
    .option("--copy-from <repo>", "Take both from the same milestone in another repo of the owner")
    .description("Create a milestone when it is missing")
    .action((title: string, request: MilestoneRequest) =>
      run((options) => milestoneEnsure(title, request, context, options, askConfirm)),
    );
  program
    .command("gh:repo:create")
    .argument("[name]", "owner/name. Without it: repository in package.json")
    .option("--public", "Everybody can read it")
    .option("--private", "Only people you add can read it")
    .description("Create the repo on GitHub and push main and develop")
    .action((name: string | undefined, request: { public?: boolean; private?: boolean }) =>
      run((options) => repoCreate(name, request, context, options, askConfirm)),
    );
  program
    .command("gh:repo:visibility")
    .option("--public", "Everybody can read it")
    .option("--private", "Only people you add can read it")
    .description("Make this repo public or private")
    .action((request: { public?: boolean; private?: boolean }) =>
      run((options) => repoVisibility(request, context, options, askConfirm)),
    );
}
