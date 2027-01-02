// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Commands that only read, whatever options they get. */
const LOOKS = new Set([
  "info",
  "doctor",
  "commands",
  "machine list",
  "machine load",
  "machine profile",
  "config validate",
  "config schema",
  "guide status",
  "git:tag:verify",
  "gh:account:list",
  "gh:work:list",
  "gh:project:inspect",
  "gh:issue:list",
  "gh:issue:view",
  "gh:org:audit",
  "gh:pr:list",
  "gh:pr:checks",
  "gh:pr:dependabot list",
  "gh:run:watch",
  "gh:run:logs",
  "gh:release:status",
  "npm:deps:outdated",
  "npm:list-published-versions",
  "npm:resolve-publish-dist-tag",
  "npm:pack:smoke",
  "changeset:status",
  "changeset:notes",
  "deploy:list",
  "deploy:logs",
  "deploy:secret list",
]);

/** Commands that ask a person for a password, or that run until somebody stops them. */
const TERMINAL = new Set([
  "deploy:secret set",
  "dev",
  "machine signin",
  "machine ssh",
  "npm:publish:local",
  "npm:deprecate:reservation",
  "npm:trust",
]);

/** What a command does. Everything that is not listed counts as a change, which is the safe side. */
export const kindOf = (name: string): "look" | "change" | "terminal" =>
  LOOKS.has(name) ? "look" : TERMINAL.has(name) ? "terminal" : "change";

/** The names above, for the test that each of them exists. */
export const NAMED_KINDS: readonly string[] = [...LOOKS, ...TERMINAL];
