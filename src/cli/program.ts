// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { Command, CommanderError } from "commander";
import { removeOldAlias } from "../commands/alias.js";
import { initConfig, migrateConfig, validateConfig } from "../commands/config.js";
import { doctor, machineProfile } from "../commands/doctor.js";
import { guideOff, guideOn, guideStatus } from "../commands/guide.js";
import { info } from "../commands/info.js";
import { machine } from "../commands/machine.js";
import { machineList } from "../commands/machine-list.js";
import { machineLoad } from "../commands/machine-load.js";
import { machineSignin } from "../commands/machine-signin.js";
import { machineUninstall } from "../commands/machine-uninstall.js";
import { machineSsh } from "../commands/machine-ssh.js";
import { buildJsonSchema } from "../config/schema.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  Runner,
  SshRequest,
} from "../types/index.js";
import { createReporter } from "../output/reporter.js";
import { withGithubAccount } from "../github/account.js";
import { askGuide } from "../guide/ask.js";
import { ownRoot, ownVersion } from "../util/own-package.js";
import { CliError } from "./cli-error.js";
import { ACCOUNT_DESCRIPTION, addGithubCommands } from "./github-commands.js";
import { addDeployCommands } from "./deploy-commands.js";
import { addGithubWorkCommands } from "./github-work-commands.js";
import { addNpmCommands } from "./npm-commands.js";
import { addRepoCommands } from "./repo-commands.js";
import { addVcsCommands } from "./vcs-commands.js";
import { ExitCode } from "./exit-code.js";
import { listCommands } from "./list-commands.js";
import { askConfirm, askText, pickCommand } from "./prompts.js";

/** Prints a result: one JSON object on stdout with `--json`, plain lines otherwise. */
function print(context: CliContext, options: GlobalOptions, result: CommandResult): void {
  const warnings = result.warnings ?? [];
  for (const warning of warnings) {
    context.stderr(`Warning: ${warning}\n`);
  }
  context.stdout(
    options.json
      ? `${JSON.stringify({ ok: !result.exitCode, ...result.data, warnings })}\n`
      : `${result.text.join("\n")}\n`,
  );
}

/** Builds the command tree. `exitCode` gives the code of the command that ran. */
export function createProgram(base: CliContext): {
  program: Command;
  exitCode: () => number;
  finish: (exitCode: number) => void;
} {
  const program = new Command("vk");
  let exitCode: number = ExitCode.success;
  let name = "";
  const { context, start, finish } = createReporter(base, () => program.opts<GlobalOptions>());
  program.hook("preAction", (_program, command) => {
    const names: string[] = [];
    let at = command;
    while (at.parent) {
      names.unshift(at.name());
      at = at.parent;
    }
    name = names.join(" ");
  });
  const run: Runner = async (action) => {
    const options = program.opts<GlobalOptions>();
    start(name);
    const result = await action(options);
    print(context, options, result);
    exitCode = result.exitCode ?? ExitCode.success;
  };

  program
    .description("Set up machines, run repo tasks and hooks, and drive Git Flow and GitHub.")
    .version(ownVersion(), "-v, --version", "Show the version")
    .option("-y, --yes", "Take every default and ask nothing", false)
    .option("--json", "Print one JSON object on stdout and send logs to stderr", false)
    .option("--dry-run", "Show what would change and change nothing", false)
    .option("--verbose", "Show every program that runs, with its time and output", false)
    .option("--quiet", "Show only the result, without steps", false)
    .exitOverride()
    .configureOutput({ writeOut: context.stdout, writeErr: context.stderr });

  program
    .command("info")
    .option("--account <login>", ACCOUNT_DESCRIPTION)
    .description("Show the repo, its config and its GitHub mode")
    .action(({ account }: { account?: string }) =>
      run(() => info(withGithubAccount(context, account))),
    );

  program
    .command("doctor")
    .description("Check this machine and repo, with a fix for each problem")
    .action(() => run(() => doctor(context)));

  program
    .command("commands")
    .description("List every command. With --json also its arguments and options, for programs")
    .action(() => run(() => listCommands(program)));

  const machineCommand = program.command("machine").description("Set up the tools of this machine");
  for (const action of ["install", "update"] as const) {
    machineCommand
      .command(action)
      .argument("[tools...]", "Tool ids. Without any: the base set and the tools in vk.json")
      .option("--profile <name>", "base, or full for every tool of a developer", "base")
      .description(
        action === "install" ? "Install the tools that are missing" : "Update installed tools",
      )
      .action((ids: string[], { profile }: { profile: string }) =>
        run((options) => machine(action, { ids, profile }, context, options, askConfirm)),
      );
  }
  machineCommand
    .command("uninstall")
    .argument("<tools...>", "Tool ids, as vk machine list shows them")
    .description("Remove tools and apps with the package manager that installed them")
    .action((ids: string[]) =>
      run((options) => machineUninstall(ids, context, options, askConfirm)),
    );
  machineCommand
    .command("list")
    .argument("[tools...]", "Tool ids. Without any: everything that vk can install")
    .option("--kind <kind>", "tool, app or all", "all")
    .option("--installed", "Only what is installed", false)
    .option("--updates", "Only what has a newer version", false)
    .description("List every tool and app that vk can install, with its version and its update")
    .action((ids: string[], request: { kind: string; installed: boolean; updates: boolean }) =>
      run((options) => machineList({ ids, ...request }, context, options)),
    );
  machineCommand
    .command("profile")
    .description("Show the CPU, RAM, GPUs, free disk space and the size of local models that fit")
    .action(() => run(() => machineProfile(context)));
  machineCommand
    .command("load")
    .description("Show the current CPU, memory and graphics card load")
    .action(() => run(() => machineLoad(context)));
  machineCommand
    .command("ssh")
    .description("Create an SSH key, sign commits with it and add it to GitHub")
    .option("--name <name>", "Your name for commits")
    .option("--email <email>", "Your email for commits")
    .action((request: SshRequest) =>
      run((options) =>
        machineSsh(request, context, options, { text: askText, confirm: askConfirm }),
      ),
    );

  machineCommand
    .command("signin")
    .argument(
      "[tools...]",
      "gh, wrangler, doctl, claude-cli, agy-cli or grok-build. Without any: all of them",
    )
    .option("--check", "Only show which tools are signed in", false)
    .description("Sign in to the installed tools. Exits with 2 while one is not signed in")
    .action((ids: string[], request: { check: boolean }) =>
      run((options) => machineSignin(ids, request, context, options, askConfirm)),
    );

  const config = program.command("config").description("Create, check or move vk.json");
  config
    .command("init")
    .description("Write a first .vishwakarma/vk.json")
    .action(() => run((options) => initConfig(context, options, askText)));
  config
    .command("migrate")
    .description("Move the config of vk 0.2 to .vishwakarma/vk.json")
    .action(() => run((options) => migrateConfig(context, options, askConfirm)));
  config
    .command("validate")
    .description("Check the config of this repo")
    .action(() => run(() => validateConfig(context)));
  config
    .command("schema")
    .description("Print the JSON Schema of vk.json")
    .action(() => {
      context.stdout(`${JSON.stringify(buildJsonSchema(), null, 2)}\n`);
    });

  program
    .command("alias")
    .description("Clean up the devenv command of vk 0.2")
    .command("remove")
    .description("Remove the devenv command vk 0.2 could add")
    .action(() => run((options) => removeOldAlias(context, options, askConfirm)));
  const guide = program
    .command("guide")
    .description("Show the vk command when somebody types the git or gh one");
  guide
    .command("on")
    .description("Guide Bash, Zsh, PowerShell and Claude Code on this machine")
    .action(() => run((options) => guideOn(context, options, askConfirm)));
  guide
    .command("off")
    .description("Take the guide out of every file again")
    .action(() => run((options) => guideOff(context, options, askConfirm)));
  guide
    .command("status")
    .description("Show where the guide is on")
    .action(() => run(() => guideStatus(context)));
  addVcsCommands(program, context, run);
  addRepoCommands(program, context, run);
  addGithubCommands(program, context, run);
  addGithubWorkCommands(program, context, run);
  addNpmCommands(program, context, run);
  addDeployCommands(program, context, run);
  return { program, exitCode: () => exitCode, finish };
}

/** Reports a failure and returns its exit code. */
function fail(context: CliContext, json: boolean, error: unknown): number {
  const exitCode = error instanceof CliError ? error.exitCode : ExitCode.error;
  const message = error instanceof Error ? error.message : String(error);
  // Commander has already written its own message to stderr.
  if (!(error instanceof CommanderError)) {
    context.stderr(`Error: ${message}\n`);
  }
  if (json) {
    context.stdout(`${JSON.stringify({ ok: false, error: { message, exitCode } })}\n`);
  }
  return exitCode;
}

/** Runs the CLI with the arguments after `vk` and returns the exit code. */
export async function runCli(args: string[], context: CliContext): Promise<number> {
  if (args[0] === "guide" && (args[1] === "check" || args[1] === "hook")) {
    const main = path.join(ownRoot, "dist", "cli", "main.js");
    return askGuide(args.slice(1), context, askConfirm, main);
  }
  const { program, exitCode, finish } = createProgram(context);
  try {
    let argv = args;
    if (argv.length === 0) {
      if (!context.interactive) {
        program.outputHelp();
        return ExitCode.success;
      }
      argv = await pickCommand();
    }
    // -V is how it was called before.
    await program.parseAsync(argv[0] === "-V" ? ["--version"] : argv, { from: "user" });
    finish(exitCode());
    return exitCode();
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) {
      return ExitCode.success;
    }
    const code = fail(context, args.includes("--json"), error);
    finish(code);
    return code;
  }
}
