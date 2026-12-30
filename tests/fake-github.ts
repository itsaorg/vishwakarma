// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { runCli } from "../src/cli/program.js";
import type { CliContext, ExecResult } from "../src/types/index.js";
import { fakeContext, tempTree } from "./helpers.js";

type Reply = Partial<ExecResult> | object | undefined;
/**
 * Answers one gh call. REST calls come as "METHOD path", GraphQL as "graphql <query>", and the
 * rest as the arguments of gh. Text that is not JSON comes as `{ text }`.
 */
export type Server = (call: string, body: Record<string, unknown>) => Reply;

const isResult = (reply: object): reply is Partial<ExecResult> => "code" in reply;

function parseBody(input: string | undefined): Record<string, unknown> {
  try {
    return (input ? JSON.parse(input) : {}) as Record<string, unknown>;
  } catch {
    return { text: input };
  }
}

/** Runs `vk` with a fake GitHub, and returns the exit code, the JSON and every call that writes. */
export async function vk(
  args: string[],
  server: Server,
  files: Record<string, unknown> = {},
  overrides: Partial<CliContext> = {},
) {
  const root = overrides.cwd ?? tempTree({ ".git/HEAD": "", ...files });
  const writes: string[] = [];
  const context = fakeContext({
    cwd: root,
    exec: (file, list, _cwd, input) => {
      if (file === "git") return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      const body = parseBody(input);
      const method = list.includes("--method") ? (list[list.indexOf("--method") + 1] ?? "") : "GET";
      const target = list.find((part) => /^(?:repos|orgs|users|user)\b/.test(part)) ?? "";
      const call =
        list[1] === "graphql"
          ? `graphql ${String(body.query)}`
          : list[0] === "api"
            ? `${method} ${target}`
            : list.join(" ");
      const reads = /^(?:pr|run|issue|release) (?:view|list) /.test(call);
      if (
        (method !== "GET" || list[0] !== "api" || call.startsWith("graphql mutation")) &&
        !reads
      ) {
        writes.push(call.replace(/\(\$input.*?\{ (\w+).*/, " $1"));
      }
      const reply = server(call, body);
      if (reply === undefined) return { code: 1, stdout: "", stderr: `no answer for ${call}` };
      if (isResult(reply)) return { code: 0, stdout: "", stderr: "", ...reply };
      const paged = list.includes("--slurp") ? [reply] : reply;
      return { code: 0, stdout: JSON.stringify(paged), stderr: "" };
    },
    ...overrides,
  });
  const code = await runCli([...args, "--json"], context);
  const data = JSON.parse(context.out()) as Record<string, unknown> & {
    error?: { message: string };
  };
  return { code, data, writes, root };
}
