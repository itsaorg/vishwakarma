// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Confirm } from "../cli/allowed.js";
import { CliError } from "../cli/cli-error.js";
import { ExitCode } from "../cli/exit-code.js";
import { locate } from "../installers/find-part.js";
import { INSTALLERS, getInstaller } from "../installers/registry.js";
import type {
  CliContext,
  CommandResult,
  GlobalOptions,
  Installer,
  SignInResult,
  SignInSpec,
} from "../types/index.js";

const MARKS: Record<SignInResult["status"], string> = {
  "signed-in": "✅",
  "signed-out": "👉",
  unknown: "❔",
  missing: "➖",
};
/** Some tools ask their server, which can take a moment. */
const CHECK_MS = 30_000;

type Tool = Installer & { signIn: SignInSpec };
const hasSignIn = (tool: Installer): tool is Tool => tool.signIn !== undefined;

/** The tools that were named, or every one that has a sign-in. */
function select(ids: string[]): Tool[] {
  const known = INSTALLERS.filter(hasSignIn);
  if (ids.length === 0) {
    return known;
  }
  return [...new Set(ids)].map(getInstaller).map((tool) => {
    if (!hasSignIn(tool)) {
      const names = known.map(({ id }) => id).join(", ");
      throw new CliError(`vk knows no sign-in for "${tool.id}". It does for: ${names}.`);
    }
    return tool;
  });
}

/** `vk machine signin`: which tools are signed in, and the own sign-in of each one that is not. */
export async function machineSignin(
  ids: string[],
  { check = false }: { check?: boolean },
  context: CliContext,
  options: GlobalOptions,
  confirm: Confirm,
): Promise<CommandResult> {
  // Only a person can sign in, so without a terminal there is nothing to open.
  const canOpen = context.interactive && !options.json && !options.dryRun && !check;

  const look = ({ id, title, signIn }: Tool, file: string | null): SignInResult => {
    const command = signIn.login.join(" ");
    const result = (status: SignInResult["status"], detail: string): SignInResult => ({
      id,
      title,
      status,
      detail,
      command,
    });
    if (!file) {
      return result("missing", `not installed. Run: vk machine install ${id}`);
    }
    if (!signIn.check) {
      return result("unknown", `it has no command that tells. To sign in, run: ${command}`);
    }
    // The output can hold an email address or a token, so only the exit code is used.
    const { code } = context.exec(file, signIn.check, context.home, undefined, CHECK_MS);
    if (code === null) {
      return result("unknown", `the check did not run. To sign in, run: ${command}`);
    }
    return code === 0
      ? result("signed-in", "signed in")
      : result("signed-out", `not signed in. Run: ${command}`);
  };

  const results: SignInResult[] = [];
  for (const tool of select(ids)) {
    const [command, ...login] = tool.signIn.login;
    const found = locate(context, command);
    const file = found && (tool.signIn.genuine?.(found) ?? true) ? found : null;
    let result = look(tool, file);
    // With --yes, a tool that cannot tell is opened only by name. Otherwise every run opens it.
    const open =
      result.status === "signed-out" ||
      (result.status === "unknown" && (!options.yes || ids.length > 0));
    if (canOpen && file && open) {
      const question =
        result.status === "unknown"
          ? `Sign in to ${tool.title}? vk cannot tell whether you already are.`
          : `Sign in to ${tool.title} now?`;
      if (options.yes || (await confirm(question))) {
        const code = context.run([file, ...login], context.home);
        result = look(tool, file);
        if (result.status === "unknown" && code === 0) {
          result = {
            ...result,
            detail: `${command} finished its sign-in`,
          };
        }
      }
    }
    results.push(result);
  }
  const open = results.filter(
    ({ status }) => status === "signed-out" || (status === "missing" && ids.length > 0),
  );
  return {
    data: { results, complete: open.length === 0, dryRun: options.dryRun },
    text: results.map(({ title, status, detail }) => `${MARKS[status]} ${title}: ${detail}`),
    exitCode: open.length > 0 ? ExitCode.blocked : ExitCode.success,
  };
}
