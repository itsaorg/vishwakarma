// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { cardList, cardView } from "../commands/cards.js";
import {
  accountList,
  boardInit,
  boardInspect,
  claim,
  labelSync,
  move,
  orgAudit,
  orgRuleset,
  renew,
  workList,
} from "../commands/github.js";
import { withGithubAccount } from "../github/account.js";
import { codeowners } from "../github/codeowners.js";
import type { CliContext, Runner } from "../types/index.js";
import { collect } from "./collect.js";
import { askConfirm } from "./prompts.js";

/** Help text shared by commands that accept `--account`. */
export const ACCOUNT_DESCRIPTION = "GitHub CLI account to use, without changing the active one";

/** Adds the `gh:*` commands. */
export function addGithubCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("gh:account:list")
    .description("List the GitHub accounts that GitHub CLI is signed in to")
    .option(
      "--organizations",
      "Also list the names of their organizations, and nothing else of them",
    )
    .action(({ organizations }: { organizations?: boolean }) =>
      run(() => accountList(organizations === true, context)),
    );
  program
    .command("gh:work:list")
    .option(
      "--ignore <owner>",
      "Leave out an organization or a repo (owner or owner/repo). Can be repeated",
      collect,
    )
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description(
      "List organizations, projects, repos, open issues and open pull requests of an account",
    )
    .action(({ account, ignore }: { account?: string; ignore?: string[] }) =>
      run(() => workList(ignore ?? [], withGithubAccount(context, account))),
    );
  program
    .command("gh:codeowners")
    .description("Write .github/CODEOWNERS from vk.json")
    .action(() => run((options) => codeowners(context, options)));
  program
    .command("gh:project:init")
    .option("--owner <login>", "User or organization that owns the board")
    .description("Create the board, or add what is missing")
    .action(({ owner }: { owner?: string }) =>
      run((options) => boardInit(owner, context, options, askConfirm)),
    );
  program
    .command("gh:project:inspect")
    .option("--owner <login>", "User or organization that owns the board")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show the board and what it misses")
    .action(({ owner, account }: { owner?: string; account?: string }) =>
      run(() => boardInspect(owner, withGithubAccount(context, account))),
    );
  program
    .command("gh:label:sync")
    .option("--migrate", "Move issues from the old labels, then remove those", false)
    .description("Create and update the labels in .github/labels.json")
    .action(({ migrate }: { migrate: boolean }) =>
      run((options) => labelSync(migrate, context, options, askConfirm)),
    );
  program
    .command("gh:issue:list")
    .option("--status <status>", "backlog, ready, in-progress, in-review, blocked or done")
    .option("--role <role>", "Only cards with this role, for example shilpi")
    .option("--agent <id>", "Only cards with this agent, for example claude")
    .option("--repo <name>", "Only cards of this repo")
    .option("--assignee <login>", "Only cards of this person. @me is you")
    .option(
      "--if-changed <etag>",
      "The etag of an earlier list. Asks for the cards only if they changed",
    )
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("List the open cards of every repo on the board")
    .action(({ account, ...request }: Parameters<typeof cardList>[0] & { account?: string }) =>
      run(() => cardList(request, withGithubAccount(context, account))),
    );
  program
    .command("gh:issue:view")
    .argument("<number>")
    .option("--repo <name>", "Another repo of the same owner")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show one card, with its text and who claimed it")
    .action((card: string, { account, ...request }: { repo?: string; account?: string }) =>
      run(() => cardView(card, request, withGithubAccount(context, account))),
    );
  program
    .command("gh:issue:claim")
    .argument("<number>")
    .requiredOption("--agent <id>", "Who claims it, for example claude")
    .option("--role <role>", "The role, for example shilpi")
    .option("--lease <minutes>", "Let the claim end after this time, unless it is renewed")
    .option("--device <name>", "A name for this device. Everybody can read it")
    .option("--take-over", "Also claim a card in progress whose lease has ended", false)
    .description("Claim a card that is ready. Exits with 2 when somebody was first")
    .action((card: string, request: Parameters<typeof claim>[1]) =>
      run((options) => claim(card, request, context, options)),
    );
  program
    .command("gh:issue:renew")
    .argument("<number>")
    .requiredOption("--claim <id>", "The claim.id that gh:issue:claim gave")
    .description("Keep a claim with a lease. Exits with 2 when the claim no longer counts")
    .action((card: string, request: { claim: string }) =>
      run((options) => renew(card, request.claim, context, options)),
    );
  program
    .command("gh:issue:move")
    .argument("<number>")
    .requiredOption("--status <status>", "backlog, ready, in-progress, in-review, blocked or done")
    .description("Move a card on the board")
    .action((card: string, { status }: { status: string }) =>
      run((options) => move(card, status, context, options)),
    );
  program
    .command("gh:org:audit")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show how the branches of each repo are guarded")
    .action(({ account }: { account?: string }) =>
      run(() => orgAudit(withGithubAccount(context, account))),
    );
  program
    .command("gh:org:ruleset")
    .description("Guard main and develop of this repo, in the way its GitHub plan allows")
    .action(() => run((options) => orgRuleset(context, options, askConfirm)));
}
