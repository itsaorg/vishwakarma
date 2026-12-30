// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { Command, CommanderError } from "commander";
import { alias } from "../commands/alias.js";
import { initConfig, validateConfig } from "../commands/config.js";
import { doctor } from "../commands/doctor.js";
import { info } from "../commands/info.js";
import { machine } from "../commands/machine.js";
import { machineSsh } from "../commands/machine-ssh.js";
import { buildJsonSchema } from "../config/schema.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  Runner,
  SshRequest,
} from "../types/index.js";
import { ownVersion } from "../util/own-package.js";
import { CliError } from "./cli-error.js";
import { addGithubCommands } from "./github-commands.js";
import { addGithubWorkCommands } from "./github-work-commands.js";
import { addNpmCommands } from "./npm-commands.js";
import { addRepoCommands } from "./repo-commands.js";
import { ExitCode } from "./exit-code.js";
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
export function createProgram(context: CliContext): {
  program: Command;
  exitCode: () => number;
} {
  const program = new Command("vk");
  let exitCode: number = ExitCode.success;
  const run: Runner = async (action) => {
    const options = program.opts<GlobalOptions>();
    if (options.verbose) {
      context.stderr(`vk ${ownVersion()} in ${context.cwd}\n`);
    }
    const result = await action(options);
    print(context, options, result);
    exitCode = result.exitCode ?? ExitCode.success;
  };

  program
    .description("Set up machines, run repo tasks and hooks, and drive Git Flow and GitHub.")
    .version(ownVersion(), "-V, --version", "Show the version")
    .option("-y, --yes", "Take every default and ask nothing", false)
    .option("--json", "Print one JSON object on stdout and send logs to stderr", false)
    .option("--dry-run", "Show what would change and change nothing", false)
    .option("--verbose", "Print more detail on stderr", false)
    .exitOverride()
    .configureOutput({ writeOut: context.stdout, writeErr: context.stderr });

  program
    .command("info")
    .description("Show the repo, its config and its GitHub mode")
    .action(() => run(() => info(context)));

  program
    .command("doctor")
    .description("Check this machine and repo, with a fix for each problem")
    .action(() => run(() => doctor(context)));

  const machineCommand = program.command("machine").description("Set up the tools of this machine");
  for (const action of ["install", "update"] as const) {
    machineCommand
      .command(action)
      .argument("[tools...]", "Tool ids. Without any: the base set and the tools in devenv.json")
      .option("--profile <name>", "base, or full for every tool", "base")
      .description(
        action === "install" ? "Install the tools that are missing" : "Update installed tools",
      )
      .action((ids: string[], { profile }: { profile: string }) =>
        run((options) => machine(action, { ids, profile }, context, options, askConfirm)),
      );
  }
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

  const config = program.command("config").description("Create or check devenv.json");
  config
    .command("init")
    .description("Write a first .devenv/devenv.json")
    .action(() => run((options) => initConfig(context, options, askText)));
  config
    .command("validate")
    .description("Check the config of this repo")
    .action(() => run(() => validateConfig(context)));
  config
    .command("schema")
    .description("Print the JSON Schema of devenv.json")
    .action(() => {
      context.stdout(`${JSON.stringify(buildJsonSchema(), null, 2)}\n`);
    });

  const aliasCommand = program.command("alias").description("Manage the optional devenv command");
  for (const action of ["install", "remove"] as const) {
    aliasCommand
      .command(action)
      .description(
        action === "install"
          ? "Add devenv next to vk, unless another devenv is on PATH"
          : "Remove the devenv command this package added",
      )
      .action(() => run((options) => alias(action, context, options, askConfirm)));
  }
  addRepoCommands(program, context, run);
  addGithubCommands(program, context, run);
  addGithubWorkCommands(program, context, run);
  addNpmCommands(program, context, run);
  return { program, exitCode: () => exitCode };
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
  const { program, exitCode } = createProgram(context);
  try {
    let argv = args;
    if (argv.length === 0) {
      if (!context.interactive) {
        program.outputHelp();
        return ExitCode.success;
      }
      argv = await pickCommand();
    }
    await program.parseAsync(argv, { from: "user" });
    return exitCode();
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) {
      return ExitCode.success;
    }
    return fail(context, args.includes("--json"), error);
  }
}
