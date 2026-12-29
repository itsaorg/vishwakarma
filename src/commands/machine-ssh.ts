// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { applySsh, keyFiles, planSsh, readGit } from "../ssh/setup.js";
import type { CliContext, CommandResult, GlobalOptions, SshRequest } from "../types/index.js";

const MARKS = { ok: "✅", done: "✅", todo: "➡️ ", manual: "👉", failed: "❌" } as const;

/** `vk machine ssh`: a key, ssh-agent, git signing, and the key on GitHub. */
export async function machineSsh(
  request: SshRequest,
  context: CliContext,
  options: GlobalOptions,
  ask: {
    text: (message: string, fallback: string) => Promise<string>;
    confirm: (message: string) => Promise<boolean>;
  },
): Promise<CommandResult> {
  const canAsk = context.interactive && !options.json && !options.yes && !options.dryRun;
  const value = async (given: string | undefined, key: string, label: string): Promise<string> => {
    const known = given ?? readGit(context, key);
    return known || !canAsk ? known : (await ask.text(label, "")).trim();
  };
  const name = await value(request.name, "user.name", "Your name for commits");
  const email = await value(request.email, "user.email", "Your email for commits");
  if (email && !/^[^\s@-][^\s@]*@[^\s@]+$/.test(email)) {
    throw new CliError("That is not a valid email address.");
  }

  const plan = planSsh(context, { name, email }, canAsk);
  const open = plan.filter(({ state }) => state === "todo");
  let steps = plan;
  if (open.length > 0 && !options.dryRun) {
    if (!options.yes) {
      if (!canAsk) {
        throw new CliError("Pass --yes to run these steps without a prompt, or --dry-run.");
      }
      context.stderr(`${open.map(({ detail }) => `- ${detail}`).join("\n")}\n`);
      if (!(await ask.confirm("Do this now?"))) {
        return { data: { steps: plan, complete: false }, text: ["Nothing was changed."] };
      }
    }
    mkdirSync(path.dirname(keyFiles(context.home).secret), { recursive: true, mode: 0o700 });
    steps = applySsh(context, plan);
  }
  const created = steps.some(({ id, state }) => id === "key" && state === "done");
  return {
    data: {
      steps,
      complete: steps.every(({ state }) => state === "ok" || state === "done"),
      dryRun: options.dryRun,
    },
    text: steps.flatMap(({ state, detail, commands }) => [
      `${MARKS[state]} ${detail}`,
      ...(state === "todo" ? commands.map((command) => `     ${command.join(" ")}`) : []),
    ]),
    warnings:
      created && !canAsk
        ? ["The new key has no passphrase. Add one with: ssh-keygen -p -f ~/.ssh/id_ed25519"]
        : [],
    exitCode: steps.some(({ state }) => state === "failed") ? ExitCode.error : ExitCode.success,
  };
}
