// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import type { CliContext, SshRequest, SshStep } from "../types/index.js";

type Command = [string, ...string[]];

const SCOPES = "gh auth refresh -h github.com -s admin:public_key,admin:ssh_signing_key";

const step = (
  id: SshStep["id"],
  state: SshStep["state"],
  detail: string,
  commands: Command[] = [],
): SshStep => ({ id, state, detail, commands });

/** The key pair `vk` uses. An existing one is always kept. */
export function keyFiles(home: string): { secret: string; open: string } {
  const secret = path.join(home, ".ssh", "id_ed25519");
  return { secret, open: `${secret}.pub` };
}

/** Reads one global git setting, or returns an empty string. */
export function readGit(context: CliContext, key: string): string {
  const result = context.exec("git", ["config", "--global", "--get", key], context.cwd);
  return result.code === 0 ? result.stdout.trim() : "";
}

/** The type and body of a public key, without its comment. */
const keyBody = (line: string): string => line.trim().split(/\s+/).slice(0, 2).join(" ");

/** Creates the key, unless there is one. ssh-keygen asks for the passphrase itself. */
function planKey(context: CliContext, email: string, askPassphrase: boolean): SshStep {
  const { secret, open } = keyFiles(context.home);
  if (existsSync(secret) && existsSync(open)) {
    return step("key", "ok", `${secret} is kept`);
  }
  if (existsSync(secret) || existsSync(open)) {
    const missing = existsSync(secret) ? open : secret;
    return step("key", "manual", `${missing} is missing. Restore it, or move the other half away.`);
  }
  if (!email) {
    return step("key", "manual", "The key needs an email address. Pass --email.");
  }
  return step("key", "todo", `Create ${secret}`, [
    [
      ...(["ssh-keygen", "-t", "ed25519", "-C", email, "-f", secret] satisfies Command),
      ...(askPassphrase ? [] : ["-N", ""]),
    ],
  ]);
}

/** Loads the key into a running ssh-agent. Starting one needs the person. */
function planAgent(context: CliContext): SshStep {
  const { secret, open } = keyFiles(context.home);
  // 0 means it holds keys, 1 means it is empty, anything else means it does not answer.
  const agent = context.exec("ssh-add", ["-l"], context.cwd);
  if (agent.code !== 0 && agent.code !== 1) {
    const start =
      context.platform === "win32"
        ? "Set-Service ssh-agent -StartupType Automatic; Start-Service ssh-agent (in PowerShell as admin)"
        : 'eval "$(ssh-agent -s)"';
    return step("agent", "manual", `ssh-agent is not running. Start it with: ${start}`);
  }
  if (existsSync(open)) {
    const print = context.exec("ssh-keygen", ["-lf", open], context.cwd).stdout;
    const fingerprint = /SHA256:\S+/.exec(print)?.[0];
    if (fingerprint && agent.stdout.includes(fingerprint)) {
      return step("agent", "ok", "ssh-agent holds the key");
    }
  }
  const keychain = context.platform === "darwin" ? ["--apple-use-keychain"] : [];
  return step("agent", "todo", "Add the key to ssh-agent", [["ssh-add", ...keychain, secret]]);
}

/** Sets git's name and email where they are missing or different. */
function planIdentity(context: CliContext, { name = "", email = "" }: SshRequest): SshStep {
  if (!name || !email) {
    return step("git-identity", "manual", "Git has no name or email yet. Pass --name and --email.");
  }
  const commands = Object.entries({ "user.name": name, "user.email": email })
    .filter(([key, value]) => readGit(context, key) !== value)
    .map(([key, value]): Command => ["git", "config", "--global", key, value]);
  return commands.length === 0
    ? step("git-identity", "ok", "Git has your name and email")
    : step("git-identity", "todo", "Set git's name and email", commands);
}

/** Signs commits and tags with the key, unless git already signs with something else. */
function planSigning(context: CliContext): SshStep {
  const open = keyFiles(context.home).open.replaceAll("\\", "/");
  const current = readGit(context, "user.signingkey");
  if (current && current.replaceAll("\\", "/") !== open) {
    return step("git-signing", "manual", "Git already signs with another key, so it is kept.");
  }
  const wanted = {
    "gpg.format": "ssh",
    "user.signingkey": open,
    "commit.gpgsign": "true",
    "tag.gpgsign": "true",
  };
  const commands = Object.entries(wanted)
    .filter(([key, value]) => readGit(context, key) !== value)
    .map(([key, value]): Command => ["git", "config", "--global", key, value]);
  return commands.length === 0
    ? step("git-signing", "ok", "Commits and tags are signed with the key")
    : step("git-signing", "todo", "Sign commits and tags with the key", commands);
}

/** Adds the public key to GitHub, once for signing in and once for signatures. */
function planGithub(context: CliContext, type: "authentication" | "signing"): SshStep {
  const id = `github-${type}` as const;
  const { open } = keyFiles(context.home);
  // Only the exit code is used, because the output can hold a token.
  const auth = context.exec("gh", ["auth", "status"], context.cwd).code;
  if (auth !== 0) {
    const fix = auth === null ? "vk machine install gh, then gh auth login" : "gh auth login";
    return step(id, "manual", `gh is not signed in. Run: ${fix}`);
  }
  const url = type === "signing" ? "user/ssh_signing_keys" : "user/keys";
  const listed = context.exec("gh", ["api", "--paginate", url, "--jq", ".[].key"], context.cwd);
  if (listed.code !== 0) {
    return step(id, "manual", `gh may not manage SSH keys yet. Run: ${SCOPES}`);
  }
  const known = existsSync(open) && listed.stdout.split("\n").map(keyBody);
  if (known && known.includes(keyBody(readFileSync(open, "utf8")))) {
    return step(id, "ok", `GitHub has the ${type} key`);
  }
  return step(id, "todo", `Add the public key to your GitHub account for ${type}`, [
    ["gh", "ssh-key", "add", open, "--title", `vk ${hostname()}`, "--type", type],
  ]);
}

/** Works out every step without changing anything. */
export function planSsh(
  context: CliContext,
  request: SshRequest,
  askPassphrase: boolean,
): SshStep[] {
  return [
    planKey(context, request.email ?? "", askPassphrase),
    planAgent(context),
    planIdentity(context, request),
    planSigning(context),
    planGithub(context, "authentication"),
    planGithub(context, "signing"),
  ];
}

/** Runs the steps that are still to do. Without a key, only git's identity can be set. */
export function applySsh(context: CliContext, steps: SshStep[]): SshStep[] {
  let hasKey = true;
  return steps.map((item) => {
    const { id, state, detail, commands } = item;
    let result = item;
    if (state === "todo" && !hasKey && id !== "git-identity") {
      result = { ...item, state: "failed", detail: `${detail}: skipped, because there is no key` };
    } else if (state === "todo") {
      const failed = commands.find((command) => context.run(command, context.cwd) !== 0);
      if (!failed) {
        result = { ...item, state: "done" };
      } else if (id.startsWith("github-")) {
        result = { ...item, state: "manual", detail: `${detail} failed. Run: ${SCOPES}` };
      } else {
        result = { ...item, state: "failed", detail: `${detail}: ${failed[0]} failed` };
      }
    }
    if (id === "key") {
      hasKey = result.state === "ok" || result.state === "done";
    }
    return result;
  });
}
