// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { parseConfig } from "../../src/config/load.js";
import { detectMode, parseGithubRemote } from "../../src/mode/detect.js";
import { fakeExec } from "../helpers.js";

const remote = (url: string) => ({ "git remote": { code: 0, stdout: `${url}\n` } });
const github = remote("git@github.com:acme/app.git");

describe("parseGithubRemote", () => {
  it.each([
    "git@github.com:acme/my.app.git",
    "git@github.com-work:acme/my.app.git",
    "ssh://git@github.com/acme/my.app.git",
    "ssh://git@ssh.github.com:443/acme/my.app.git",
    "https://github.com/acme/my.app",
    "https://user:secret@github.com/acme/my.app.git/",
  ])("reads %s", (url) => {
    expect(parseGithubRemote(url)).toEqual({ owner: "acme", repo: "my.app" });
  });

  it.each([
    "git@gitlab.com:acme/app.git",
    "https://github.com.example.org/acme/app",
    "https://notgithub.com/acme/app",
    "../app",
    "",
  ])("ignores %s", (url) => {
    expect(parseGithubRemote(url)).toBeNull();
  });
});

describe("detectMode", () => {
  it("is local-only without a GitHub remote", () => {
    expect(detectMode("/r", null, fakeExec()).mode).toBe("local-only");
    const gitlab = fakeExec(remote("git@gitlab.com:acme/app.git"));
    expect(detectMode("/r", null, gitlab).basis).toBe("no-github-remote");
  });

  it.each([
    ["User", "personal"],
    ["Organization", "organization"],
  ])("maps a GitHub %s to %s", (type, mode) => {
    const exec = fakeExec({ ...github, "gh api": { code: 0, stdout: `${type}\n` } });
    expect(detectMode("/r", null, exec)).toMatchObject({ mode, owner: "acme", repo: "app" });
  });

  it("says why when it cannot ask GitHub", () => {
    const missing = detectMode("/r", null, fakeExec({ ...github, "gh api": { code: null } }));
    expect(missing.mode).toBe("unknown");
    expect(missing.warnings[0]).toMatch(/gh CLI is not installed/);
    expect(detectMode("/r", null, fakeExec(github)).warnings[0]).toMatch(/could not reach/);
  });

  it("lets the config decide", () => {
    const config = parseConfig({ name: "x", github: { mode: "personal", owner: "me" } }, "x");
    expect(detectMode("/r", config, fakeExec(github))).toMatchObject({
      mode: "personal",
      basis: "config",
      owner: "me",
    });
  });
});
