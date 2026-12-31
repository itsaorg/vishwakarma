// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => file.endsWith(".ts"))
  .map((file) => ({ file, text: readFileSync(`src/${file}`, "utf8") }));

/** The files that match a pattern, outside the given places. */
const users = (pattern: RegExp, ...allowed: RegExp[]): string[] =>
  sources
    .filter(({ file, text }) => pattern.test(text) && !allowed.some((place) => place.test(file)))
    .map(({ file }) => file);

describe("the ports", () => {
  // The installers and the doctor look for the programs themselves. The reporter hides their
  // private output. The guide reads the commands that people type.
  const programs = [/^guide\//, /^installers\//, /^doctor\/checks\.ts$/, /^output\/reporter\.ts$/];

  it("lets only the Git adapter run git", () => {
    expect(users(/["']git["']/, /^vcs\/git\.ts$/, ...programs)).toEqual([]);
    expect(users(/(?:exec|run)\(\s*\[?\s*["']git["']/, /^vcs\/git\.ts$/)).toEqual([]);
  });

  it("lets only the GitHub adapters run gh", () => {
    const adapters = [/^github\//, /^board\/github(?:-list)?\.ts$/];
    expect(users(/["']gh["']/, ...adapters, ...programs)).toEqual([]);
    expect(users(/(?:exec|run)\(\s*\[?\s*["'`]gh["'`]/, ...adapters)).toEqual([]);
    const calls = /import \{[^}]*\b(?:gh|rest|restList|graphql)\b[^}]*\} from "[^"]*client\.js"/;
    expect(users(calls, ...adapters)).toEqual([]);
  });
});
