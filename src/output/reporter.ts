// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { ExitCode } from "../cli/exit-code.js";
import type { CliContext, GlobalOptions } from "../types/index.js";
import { ownVersion } from "../util/own-package.js";
import { redact } from "./redact.js";

const LINE_CHARS = 110;
const OUTPUT_LINES = 40;

/** What a person sees around a command. All of it goes to stderr. */
export interface Reporter {
  /** The context for the command. It shows each program that runs. */
  context: CliContext;
  /** The box above the first step. */
  start: (command: string) => void;
  /** The box below the last step. */
  finish: (exitCode: number) => void;
}

/** A box with one line. An emoji takes two columns in a terminal. */
function box(corners: string, sides: [string, string], line: string): string {
  const [topLeft = "", topRight = "", bottomLeft = "", bottomRight = ""] = corners;
  const width = Array.from(line.replaceAll("\uFE0F", "")).reduce(
    (sum, char) => sum + (/\p{Extended_Pictographic}/u.test(char) ? 2 : 1),
    4,
  );
  const [side, edge] = sides;
  const flat = edge.repeat(width);
  return `${topLeft}${flat}${topRight}\n${side}  ${line}  ${side}\n${bottomLeft}${flat}${bottomRight}\n`;
}

/** Programs that print an account or a token when asked about a sign-in. */
function isPrivate(program: string, args: string[]): boolean {
  return (
    (["gh", "claude"].includes(program) && args[0] === "auth") ||
    (["agy", "grok"].includes(program) && args[0] === "login") ||
    (program === "npm" && ["whoami", "token", "login", "config"].includes(args[0] ?? ""))
  );
}

const seconds = (since: number): string => `${((Date.now() - since) / 1000).toFixed(1)} s`;

/**
 * Shows what a command does. A person at a terminal gets a box, each step and a closing box.
 * `--verbose` also works without a terminal, and adds every program with its output. `--quiet`
 * and `--json` leave the boxes and steps out.
 */
export function createReporter(base: CliContext, options: () => GlobalOptions): Reporter {
  let command = "";
  let started = Date.now();
  const isQuiet = (): boolean => options().quiet === true;
  const isPretty = (): boolean => base.terminal === true && !options().json && !isQuiet();
  const isVerbose = (): boolean => options().verbose && !isQuiet();

  const line = (file: string, args: string[]): string => {
    const program = path.basename(file).replace(/\.(?:exe|cmd|bat)$/i, "");
    const text = redact([program, ...args].join(" ")).replace(/\s+/g, " ");
    return !isVerbose() && text.length > LINE_CHARS ? `${text.slice(0, LINE_CHARS)}…` : text;
  };
  const result = (text: string, code: number | null, since: number): void => {
    const end = code === null ? "did not start" : `exit code ${String(code)}`;
    base.stderr(`${code === 0 ? "✅" : "❌"} ${text} (${end}, ${seconds(since)})\n`);
  };
  /** Runs a program whose own output a person sees. */
  const watched = (text: string, work: () => number | null): number | null => {
    if (!isPretty() && !isVerbose()) {
      return work();
    }
    base.stderr(`▶️  ${text}\n`);
    const since = Date.now();
    const code = work();
    result(text, code, since);
    return code;
  };

  const context: CliContext = {
    ...base,
    exec: (file, args, cwd, input, timeoutMs, env) => {
      const text = line(file, args);
      const program = text.split(" ", 1)[0] ?? "";
      // The quick questions to Git and to the system would hide the steps that matter.
      if (isPretty() && !isVerbose() && program === "gh" && !isPrivate(program, args)) {
        base.stderr(`▶️  ${text}\n`);
      }
      const since = Date.now();
      const answer = base.exec(file, args, cwd, input, timeoutMs, env);
      if (isVerbose()) {
        const end = answer.code === null ? "did not start" : `exit code ${String(answer.code)}`;
        // Many questions are allowed to fail, so a failure is no error here.
        base.stderr(`🔎 ${text} (${end}, ${seconds(since)})\n`);
        // Both can be null when the program did not start.
        const output = [answer.stdout, answer.stderr].filter(Boolean).join("\n").trim();
        const secret = env?.GH_TOKEN;
        const safe = secret ? output.replaceAll(secret, "[hidden]") : output;
        const lines = isPrivate(program, args)
          ? ["(not shown, because it can name an account)"]
          : redact(safe).split(/\r?\n/);
        const shown = lines.slice(0, OUTPUT_LINES);
        const rest = lines.length - shown.length;
        if (output) {
          const more = rest > 0 ? [`… and ${String(rest)} more lines`] : [];
          base.stderr([...shown, ...more].map((item) => `   ${item}\n`).join(""));
        }
      }
      return answer;
    },
    run: (list, cwd, env) => {
      const [file, ...args] = list;
      return watched(line(file, args), () => base.run(list, cwd, env));
    },
    shell: (text, cwd) => {
      if (!isPretty() && !isVerbose() && !isQuiet()) {
        base.stderr(`> ${redact(text)}\n`);
      }
      return watched(redact(text), () => base.shell(text, cwd));
    },
    progress: (text) => {
      if (!isQuiet()) {
        base.stderr(`${isPretty() ? "ℹ️  " : ""}${text}\n`);
      }
    },
  };

  return {
    context,
    start: (name) => {
      command = name;
      started = Date.now();
      if (isPretty()) {
        base.stderr(box("╔╗╚╝", ["║", "═"], `▶️  ${name} — vk ${ownVersion()}`));
      }
      if (isVerbose()) {
        base.stderr(`ℹ️  vk ${ownVersion()} in ${base.cwd}\n`);
      }
    },
    finish: (exitCode) => {
      if (command && isPretty()) {
        const mark =
          exitCode === ExitCode.success ? "✅" : exitCode === ExitCode.blocked ? "✋" : "❌";
        base.stderr(box("┌┐└┘", ["│", "─"], `${mark} ${command} (${seconds(started)})`));
      }
    },
  };
}
