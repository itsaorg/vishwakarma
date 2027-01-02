// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import { deployInit, deployList, deployLogs } from "../commands/deploy.js";
import type { CliContext, Runner } from "../types/index.js";
import { deployPreview, deployRollback, deployRun } from "../commands/deploy-change.js";
import { deploySecretList, deploySecretSet } from "../commands/deploy-secret.js";
import { askConfirm, askText } from "./prompts.js";

const ASKING = { confirm: askConfirm, ask: askText };

/** Adds the `deploy:*` commands. None of them deploys anything. */
export function addDeployCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("deploy:init")
    .option(
      "--provider <id>",
      "Deployment provider, such as cloudflare-workers or digitalocean-app-platform",
    )
    .option("--name <name>", "Target name in vk.json")
    .option("--config <path>", "Path to the provider config file, relative to the repo root")
    .option("--context <name>", "Provider CLI account context, such as a doctl auth context")
    .description("Write a deployment target from the provider config in this repo")
    .action((request: { provider?: string; name?: string; config?: string; context?: string }) =>
      run((options) => deployInit(request, context, options, askConfirm)),
    );
  program
    .command("deploy:list")
    .argument("[target]", "Target name from vk.json. Without it: every target")
    .option("--env <name>", "Only this environment")
    .option("--context <name>", "Provider CLI account context, such as a doctl auth context")
    .description("Show deployment targets, apps and their versions")
    .action((target: string | undefined, request: { env?: string; context?: string }) =>
      run(() => deployList(target, request, context)),
    );
  program
    .command("deploy:logs")
    .argument("[target]", "Target name from vk.json. Can be left out when there is only one")
    .option("--env <name>", "Environment name")
    .option("--context <name>", "Provider CLI account context, such as a doctl auth context")
    .option("--limit <n>", "Maximum number of log entries to show", "50")
    .option("--seconds <n>", "How many seconds to listen for live logs", "5")
    .description("Show recent logs of a deployment target")
    .action(
      (
        target: string | undefined,
        request: { env?: string; context?: string; limit: string; seconds: string },
      ) => run(() => deployLogs(target, request, context)),
    );
  program
    .command("deploy:preview")
    .argument("[target]", "Target name from vk.json. Can be left out when there is only one")
    .option("--env <name>", "Environment name")
    .option("--remove", "Take the test address of this branch away")
    .description("Put this branch on a test address")
    .action((target: string | undefined, request: { env?: string; remove?: boolean }) =>
      run((options) => deployPreview(target, request, context, options, ASKING)),
    );
  program
    .command("deploy:run")
    .argument("[target]", "Target name from vk.json. Can be left out when there is only one")
    .option("--env <name>", "Environment name")
    .description("Deploy an environment. Production asks a person in a terminal each time")
    .action((target: string | undefined, request: { env?: string }) =>
      run((options) => deployRun(target, request, context, options, ASKING)),
    );
  program
    .command("deploy:rollback")
    .argument("[target]", "Target name from vk.json. Can be left out when there is only one")
    .option("--env <name>", "Environment name")
    .option("--to <version>", "Id of the version. Without it: the one before")
    .description("Go back to an earlier version. Data is not undone")
    .action((target: string | undefined, request: { env?: string; to?: string }) =>
      run((options) => deployRollback(target, request, context, options, ASKING)),
    );
  const secret = program.command("deploy:secret").description("The secrets of a deployment");
  secret
    .command("list")
    .argument("[target]", "Target name from vk.json. Can be left out when there is only one")
    .option("--env <name>", "Environment name")
    .description("Show the names of the secrets, never a value")
    .action((target: string | undefined, request: { env?: string }) =>
      run(() => deploySecretList(target, request, context)),
    );
  secret
    .command("set")
    .argument("<name>", "Name of the secret")
    .argument("[target]", "Target name from vk.json. Can be left out when there is only one")
    .option("--env <name>", "Environment name")
    .description("Set a secret. The program of the provider asks for the value")
    .action((name: string, target: string | undefined, request: { env?: string }) =>
      run((options) => deploySecretSet(name, target, request, context, options, ASKING)),
    );
}
