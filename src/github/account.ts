// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { CliContext, Exec, GithubAccount } from "../types/index.js";

const KEY_URLS = { authentication: "user/keys", signing: "user/ssh_signing_keys" } as const;
export const GITHUB_HOST = "github.com";
const LOGIN = /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i;

const accountEntrySchema = z.object({
  host: z.string(),
  login: z.string(),
  active: z.boolean().default(false),
  state: z.string().default("success"),
  scopes: z.string().optional(),
  gitProtocol: z.string().optional(),
});
const statusSchema = z.object({
  hosts: z.record(z.string(), z.array(accountEntrySchema)),
});

const isGhProgram = (file: string): boolean =>
  path
    .basename(file)
    .replace(/\.(?:exe|cmd|bat)$/i, "")
    .toLowerCase() === "gh";

const splitList = (text: string): string[] =>
  text
    .split(",")
    .map((item) => item.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);

function envWithoutToken(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const clean = { ...env };
  Reflect.deleteProperty(clean, "GH_TOKEN");
  Reflect.deleteProperty(clean, "GITHUB_TOKEN");
  return clean;
}

function parseStatusJson(stdout: string): GithubAccount[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return null;
  }
  const parsed = statusSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  return Object.values(parsed.data.hosts)
    .flat()
    .map(({ host, login, active, state, scopes, gitProtocol }) => ({
      host,
      login,
      active,
      state,
      scopes: scopes ? splitList(scopes) : [],
      gitProtocol: gitProtocol ?? null,
    }));
}

/** Parses plain-text `gh auth status` output while ignoring every `Token:` line. */
function parseStatusText(text: string): GithubAccount[] {
  const accounts: GithubAccount[] = [];
  let current: GithubAccount | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const login = /Logged in to (\S+) (?:account|as) (\S+)/.exec(line);
    if (login?.[1] && login[2]) {
      current = {
        host: login[1],
        login: login[2],
        active: false,
        state: "success",
        scopes: [],
        gitProtocol: null,
      };
      accounts.push(current);
      continue;
    }
    if (!current) {
      continue;
    }
    const active = /^-\s*Active account:\s*(true|false)$/i.exec(line);
    if (active?.[1]) {
      current.active = active[1].toLowerCase() === "true";
      continue;
    }
    const protocol = /^-\s*Git operations protocol:\s*(\S+)$/i.exec(line);
    if (protocol?.[1]) {
      current.gitProtocol = protocol[1];
      continue;
    }
    const scopes = /^-\s*Token scopes:\s*(.+)$/i.exec(line);
    if (scopes?.[1]) {
      current.scopes = splitList(scopes[1]);
    }
  }
  return accounts;
}

/** Whether somebody is signed in. Null means that `gh` is not installed. */
export function isSignedIn(context: CliContext): boolean | null {
  // Only the exit code is used, because the output can hold a token.
  const { code } = context.exec("gh", ["auth", "status"], context.cwd);
  return code === null ? null : code === 0;
}

/** Lists the accounts signed in to GitHub CLI. Tokens are never read or returned. */
export function listAccounts(context: CliContext): GithubAccount[] {
  const result = context.exec("gh", ["auth", "status", "--json", "hosts"], context.cwd);
  if (result.code === null) {
    throw new CliError("gh is not installed.");
  }
  const fromJson = parseStatusJson(result.stdout);
  if (fromJson !== null) {
    return fromJson;
  }
  if (/unknown flag/i.test(result.stderr)) {
    const plain = context.exec("gh", ["auth", "status"], context.cwd);
    if (plain.code === null) {
      throw new CliError("gh is not installed.");
    }
    const parsed = parseStatusText(`${plain.stdout}\n${plain.stderr}`);
    if (parsed.length > 0 || plain.code === 0 || /not logged in/i.test(plain.stderr)) {
      return parsed;
    }
    throw new CliError("gh could not list the signed-in accounts.");
  }
  if (/not logged in/i.test(`${result.stdout}\n${result.stderr}`)) {
    return [];
  }
  throw new CliError("gh could not list the signed-in accounts.");
}

/** Reads the token of one signed-in account without changing the active account. */
export function readAccountToken(context: CliContext, login: string): string {
  if (!LOGIN.test(login) || login.length > 39) {
    throw new CliError(`"${login}" is not a login on GitHub.`);
  }
  const result = context.exec(
    "gh",
    ["auth", "token", "--hostname", GITHUB_HOST, "--user", login],
    context.cwd,
    undefined,
    undefined,
    envWithoutToken(context.env),
  );
  if (result.code === null) {
    throw new CliError("gh is not installed.");
  }
  const token = result.stdout.trim();
  if (result.code !== 0 || !token) {
    throw new CliError(
      `Account "${login}" is not signed in to GitHub CLI. Check with: vk gh:account:list`,
    );
  }
  return token;
}

/**
 * Returns a context that sends the token of `account` only to started `gh` processes via
 * `GH_TOKEN`. The active account of `gh` is never changed, and the token is never saved or logged.
 */
export function withGithubAccount(context: CliContext, account?: string): CliContext {
  if (account === undefined) {
    return context;
  }
  const token = readAccountToken(context, account);
  const envWithToken = (base: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
    const next = { ...base, GH_TOKEN: token };
    Reflect.deleteProperty(next, "GITHUB_TOKEN");
    return next;
  };
  const scrub = (text: string): string => text.replaceAll(token, "[hidden]");
  return {
    ...context,
    exec: (file, args, cwd, input, timeoutMs, env) => {
      if (!isGhProgram(file)) {
        return context.exec(file, args, cwd, input, timeoutMs, env);
      }
      const answer = context.exec(
        file,
        args,
        cwd,
        input,
        timeoutMs,
        envWithToken(env ?? context.env),
      );
      return {
        code: answer.code,
        stdout: scrub(answer.stdout),
        stderr: scrub(answer.stderr),
      };
    },
    run: (command, cwd, env) =>
      isGhProgram(command[0])
        ? context.run(command, cwd, envWithToken(env ?? context.env))
        : context.run(command, cwd, env),
  };
}

/** The public keys of the account, or null when this sign-in may not read them. */
export function readKeys(context: CliContext, type: keyof typeof KEY_URLS): string[] | null {
  const args = ["api", "--paginate", KEY_URLS[type], "--jq", ".[].key"];
  const { code, stdout } = context.exec("gh", args, context.cwd);
  return code === 0 ? stdout.split("\n") : null;
}

/** The command that adds a public key to the account, so that a person can see it first. */
export const addKey = (
  file: string,
  title: string,
  type: keyof typeof KEY_URLS,
): [string, ...string[]] => ["gh", "ssh-key", "add", file, "--title", title, "--type", type];

/** Whether an account is a user or an organization, or why nobody could tell. */
export function accountKind(
  owner: string,
  exec: Exec,
  root: string,
): "user" | "organization" | "no-gh" | "no-answer" {
  const { code, stdout } = exec("gh", ["api", `users/${owner}`, "--jq", ".type"], root);
  const answer = code === 0 ? stdout.trim() : "";
  if (answer === "User" || answer === "Organization") {
    return answer === "User" ? "user" : "organization";
  }
  return code === null ? "no-gh" : "no-answer";
}
