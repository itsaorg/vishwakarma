// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { CliContext, Exec } from "../types/index.js";

const KEY_URLS = { authentication: "user/keys", signing: "user/ssh_signing_keys" } as const;

/** Whether somebody is signed in. Null means that `gh` is not installed. */
export function isSignedIn(context: CliContext): boolean | null {
  // Only the exit code is used, because the output can hold a token.
  const { code } = context.exec("gh", ["auth", "status"], context.cwd);
  return code === null ? null : code === 0;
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
