// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { exec as realExec } from "../../src/util/exec.js";
import type { Exec, ExecResult } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const ALICE_TOKEN = "gho_aliceSecretTokenValueForTesting1234";
const BOB_TOKEN = "custom-bob-token-value-for-testing-5678";
const created: string[] = [];

function trackTemp(files: Record<string, unknown> = {}): string {
  const dir = tempTree(files);
  created.push(dir);
  return dir;
}

afterEach(() => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const jsonAccounts = (includeToken = false) =>
  JSON.stringify({
    hosts: {
      "github.com": [
        {
          state: "success",
          active: true,
          host: "github.com",
          login: "alice",
          tokenSource: "keyring",
          scopes: "gist, read:org, repo",
          gitProtocol: "https",
          ...(includeToken ? { token: ALICE_TOKEN } : {}),
        },
        {
          state: "success",
          active: false,
          host: "github.com",
          login: "bob",
          tokenSource: "keyring",
          scopes: "repo",
          gitProtocol: "ssh",
          ...(includeToken ? { token: BOB_TOKEN } : {}),
        },
      ],
    },
  });

const pull = (number = 1) => ({
  number,
  title: `PR ${String(number)}`,
  url: `https://github.com/acme/app/pull/${String(number)}`,
  state: "OPEN",
  isDraft: false,
  headRefName: "feature/x",
  headRefOid: "abc",
  baseRefName: "develop",
  mergeStateStatus: "CLEAN",
  reviewDecision: null,
  author: { login: "bob" },
  statusCheckRollup: [{ name: "ci", status: "COMPLETED", conclusion: "SUCCESS" }],
});

describe("gh:account:list", () => {
  it("lists signed-in accounts in JSON and plain text without any token", async () => {
    const exec: Exec = (file, args) => {
      if (file === "gh" && args[0] === "auth" && args.includes("--json")) {
        return { code: 0, stdout: jsonAccounts(true), stderr: "" };
      }
      return { code: 1, stdout: "", stderr: "unexpected" };
    };
    const jsonContext = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:account:list", "--json"], jsonContext)).toBe(0);
    const out = jsonContext.out();
    expect(out).not.toContain(ALICE_TOKEN);
    expect(out).not.toContain(BOB_TOKEN);
    expect(out).not.toContain('"token"');
    const data = JSON.parse(out) as { ok: boolean; accounts: Record<string, unknown>[] };
    expect(data).toMatchObject({
      ok: true,
      accounts: [
        {
          host: "github.com",
          login: "alice",
          active: true,
          state: "success",
          scopes: ["gist", "read:org", "repo"],
          gitProtocol: "https",
        },
        {
          host: "github.com",
          login: "bob",
          active: false,
          state: "success",
          scopes: ["repo"],
          gitProtocol: "ssh",
        },
      ],
    });

    const textContext = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:account:list"], textContext)).toBe(0);
    expect(textContext.out()).toBe(
      "* github.com  alice (gist, read:org, repo)\n  github.com  bob (repo)\n",
    );
    expect(textContext.out()).not.toContain(ALICE_TOKEN);
    expect(textContext.out()).not.toContain(BOB_TOKEN);
  });

  it("lists only the names of the organizations of each account, each with its own token", async () => {
    const asked: string[] = [];
    const exec: Exec = (file, args, _cwd, _input, _timeoutMs, env) => {
      const line = args.join(" ");
      if (file !== "gh") {
        return { code: 1, stdout: "", stderr: "unexpected" };
      }
      if (line.startsWith("auth status")) {
        return { code: 0, stdout: jsonAccounts(), stderr: "" };
      }
      if (line.startsWith("auth token")) {
        const token = args.at(-1) === "alice" ? ALICE_TOKEN : BOB_TOKEN;
        return { code: 0, stdout: `${token}\n`, stderr: "" };
      }
      asked.push(line);
      return env?.GH_TOKEN === ALICE_TOKEN
        ? { code: 0, stdout: JSON.stringify([[{ login: "zeta" }, { login: "acme" }]]), stderr: "" }
        : { code: 1, stdout: "", stderr: `HTTP 403 for ${BOB_TOKEN}` };
    };
    const json = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:account:list", "--organizations", "--json"], json)).toBe(0);
    expect(JSON.parse(json.out())).toMatchObject({
      accounts: [
        { login: "alice", organizations: ["acme", "zeta"] },
        { login: "bob", organizations: null },
      ],
      warnings: [expect.stringContaining("Could not read the organizations of bob")],
    });
    expect(json.out()).not.toContain(ALICE_TOKEN);
    expect(json.out()).not.toContain(BOB_TOKEN);
    const list = "api --paginate --slurp user/orgs?per_page=100";
    expect(asked).toEqual([list, list]);

    const text = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:account:list", "--organizations"], text)).toBe(0);
    expect(text.out()).toContain("    acme\n    zeta\n");
  });

  it("keeps valid accounts when gh auth status exits 1 for an expired one", async () => {
    const stdout = JSON.stringify({
      hosts: {
        "github.com": [
          { host: "github.com", login: "alice", active: true, state: "success", scopes: "repo" },
          { host: "github.com", login: "old", active: false, state: "failed" },
        ],
      },
    });
    const context = fakeContext({
      cwd: trackTemp(),
      exec: () => ({ code: 1, stdout, stderr: "" }),
    });
    expect(await runCli(["gh:account:list", "--json"], context)).toBe(0);
    expect(JSON.parse(context.out())).toMatchObject({
      ok: true,
      accounts: [
        { login: "alice", active: true, state: "success" },
        { login: "old", active: false, state: "failed", scopes: [], gitProtocol: null },
      ],
    });
    const plain = fakeContext({
      cwd: trackTemp(),
      exec: () => ({ code: 1, stdout, stderr: "" }),
    });
    expect(await runCli(["gh:account:list"], plain)).toBe(0);
    expect(plain.out()).toContain("  github.com  old [failed]");
  });

  it("falls back to plain gh auth status when --json is unknown, ignoring Token lines", async () => {
    const plainStatus = [
      "github.com",
      "  ✓ Logged in to github.com account alice (keyring)",
      "  - Active account: true",
      "  - Git operations protocol: https",
      `  - Token: ${ALICE_TOKEN}`,
      "  - Token scopes: 'gist', 'read:org', 'repo'",
      "",
      "  ✓ Logged in to github.com as bob (/home/bob/.config/gh/hosts.yml)",
      "  - Active account: false",
      "  - Git operations protocol: ssh",
      `  - Token: ${BOB_TOKEN}`,
      "  - Token scopes: 'repo'",
    ].join("\n");
    const exec: Exec = (_file, args) =>
      args.includes("--json")
        ? { code: 1, stdout: "", stderr: "unknown flag: --json" }
        : { code: 0, stdout: plainStatus, stderr: "" };
    const context = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:account:list", "--json"], context)).toBe(0);
    expect(context.out()).not.toContain(ALICE_TOKEN);
    expect(context.out()).not.toContain(BOB_TOKEN);
    expect(JSON.parse(context.out())).toMatchObject({
      ok: true,
      accounts: [
        {
          host: "github.com",
          login: "alice",
          active: true,
          scopes: ["gist", "read:org", "repo"],
          gitProtocol: "https",
        },
        {
          host: "github.com",
          login: "bob",
          active: false,
          scopes: ["repo"],
          gitProtocol: "ssh",
        },
      ],
    });
  });

  it("reports empty list when not logged in, and clean errors without leaking output", async () => {
    const emptyJson = fakeContext({
      cwd: trackTemp(),
      exec: () => ({ code: 0, stdout: '{"hosts":{}}', stderr: "" }),
    });
    expect(await runCli(["gh:account:list", "--json"], emptyJson)).toBe(0);
    expect(JSON.parse(emptyJson.out())).toMatchObject({ ok: true, accounts: [] });

    const empty = fakeContext({
      cwd: trackTemp(),
      exec: () => ({ code: 1, stdout: "", stderr: "You are not logged into any GitHub hosts." }),
    });
    expect(await runCli(["gh:account:list"], empty)).toBe(0);
    expect(empty.out()).toBe("No GitHub account is signed in.\n");

    const missing = fakeContext({
      cwd: trackTemp(),
      exec: () => ({ code: null, stdout: "", stderr: "" }),
    });
    expect(await runCli(["gh:account:list", "--json"], missing)).toBe(1);
    expect(missing.out()).toContain("gh is not installed.");

    const broken = fakeContext({
      cwd: trackTemp(),
      exec: () => ({ code: 1, stdout: BOB_TOKEN, stderr: `boom ${ALICE_TOKEN}` }),
    });
    expect(await runCli(["gh:account:list", "--json"], broken)).toBe(1);
    expect(broken.out() + broken.err()).not.toContain(ALICE_TOKEN);
    expect(broken.out() + broken.err()).not.toContain(BOB_TOKEN);
  });
});

describe("--account <login>", () => {
  it("sends GH_TOKEN only in env to gh, never in argv, never to git, and never mutates env", async () => {
    const root = trackTemp({ ".git/HEAD": "" });
    const baseEnv: NodeJS.ProcessEnv = {
      PATH: "/bin",
      GH_TOKEN: ALICE_TOKEN,
      GITHUB_TOKEN: "ghp_shouldBeCleared",
    };
    const seen: { file: string; args: string[]; env: NodeJS.ProcessEnv | undefined }[] = [];
    const exec: Exec = (file, args, _cwd, _input, _timeout, env) => {
      seen.push({ file, args, env });
      if (file === "git") {
        return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      }
      if (args[0] === "auth" && args[1] === "token") {
        expect(args).toEqual(["auth", "token", "--hostname", "github.com", "--user", "bob"]);
        expect(env?.GH_TOKEN).toBeUndefined();
        expect(env?.GITHUB_TOKEN).toBeUndefined();
        return { code: 0, stdout: `${BOB_TOKEN}\n`, stderr: "" };
      }
      if (args[0] === "api" && args[1] === "user") {
        return { code: 0, stdout: JSON.stringify({ login: "bob" }), stderr: "" };
      }
      return { code: 0, stdout: JSON.stringify([pull()]), stderr: "" };
    };
    const context = fakeContext({ cwd: root, env: baseEnv, exec });
    expect(
      await runCli(["gh:pr:list", "--assignee", "@me", "--account", "bob", "--json"], context),
    ).toBe(0);

    expect(baseEnv.GH_TOKEN).toBe(ALICE_TOKEN);
    expect(baseEnv.GITHUB_TOKEN).toBe("ghp_shouldBeCleared");
    expect(seen.some(({ args }) => args.includes("switch"))).toBe(false);
    expect(seen.some(({ args }) => args.join(" ").includes(BOB_TOKEN))).toBe(false);

    const gitCalls = seen.filter(({ file }) => file === "git");
    expect(gitCalls.length).toBeGreaterThan(0);
    expect(gitCalls.every(({ env }) => env?.GH_TOKEN !== BOB_TOKEN)).toBe(true);

    const ghReadCalls = seen.filter(({ file, args }) => file === "gh" && args[0] !== "auth");
    expect(ghReadCalls.length).toBe(2);
    for (const call of ghReadCalls) {
      expect(call.env?.GH_TOKEN).toBe(BOB_TOKEN);
      expect(call.env?.GITHUB_TOKEN).toBeUndefined();
    }
    expect(ghReadCalls[1]?.args).toContain("bob");
    expect(context.out() + context.err()).not.toContain(BOB_TOKEN);
  });

  it("scrubs the token from verbose logs and error messages", async () => {
    const root = trackTemp({ ".git/HEAD": "" });
    const exec: Exec = (file, args) => {
      if (file === "git") {
        return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      }
      if (args[0] === "auth" && args[1] === "token") {
        return { code: 0, stdout: `${BOB_TOKEN}\n`, stderr: "" };
      }
      return { code: 1, stdout: "", stderr: `failed with ${BOB_TOKEN}` };
    };
    const context = fakeContext({ cwd: root, exec });
    expect(await runCli(["gh:pr:list", "--account", "bob", "--verbose", "--json"], context)).toBe(
      1,
    );
    const combined = context.out() + context.err();
    expect(combined).not.toContain(BOB_TOKEN);
    expect(combined).toContain("[hidden]");
  });

  it("passes GH_TOKEN to context.run for gh:run:logs", async () => {
    const root = trackTemp({ ".git/HEAD": "" });
    let runEnv: NodeJS.ProcessEnv | undefined;
    const exec: Exec = (file, args) => {
      if (file === "git") {
        return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      }
      if (args[0] === "auth" && args[1] === "token") {
        return { code: 0, stdout: `${BOB_TOKEN}\n`, stderr: "" };
      }
      return {
        code: 0,
        stdout: JSON.stringify({
          databaseId: 42,
          displayTitle: "ci",
          headBranch: "develop",
          status: "completed",
          conclusion: "success",
          url: "https://github.com/acme/app/actions/runs/42",
        }),
        stderr: "",
      };
    };
    const context = fakeContext({
      cwd: root,
      env: { PATH: "/bin" },
      exec,
      run: (_command, _cwd, env) => {
        runEnv = env;
        return 0;
      },
    });
    expect(await runCli(["gh:run:logs", "42", "--account", "bob", "--json"], context)).toBe(0);
    expect(runEnv?.GH_TOKEN).toBe(BOB_TOKEN);
    expect(context.out() + context.err()).not.toContain(BOB_TOKEN);
  });

  it("accepts --account on every GitHub-reading command", async () => {
    const context = fakeContext();
    await runCli(["commands", "--json"], context);
    const { commands } = JSON.parse(context.out()) as {
      commands: { name: string; options: { flag: string }[] }[];
    };
    const expected = [
      "info",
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
    ];
    for (const name of expected) {
      const command = commands.find((item) => item.name === name);
      expect(
        command?.options.map(({ flag }) => flag),
        name,
      ).toContain("--account");
    }
    const accountList = commands.find((item) => item.name === "gh:account:list");
    expect(accountList?.options.map(({ flag }) => flag)).not.toContain("--account");
  });

  it("supports --account on info and gh:issue:view without leaking the token", async () => {
    const root = trackTemp({ ".git/HEAD": "" });
    const seenEnvs: (NodeJS.ProcessEnv | undefined)[] = [];
    const exec: Exec = (file, args, _cwd, _input, _timeout, env) => {
      if (file === "git") {
        return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      }
      if (args[0] === "auth" && args[1] === "token") {
        return { code: 0, stdout: `${BOB_TOKEN}\n`, stderr: "" };
      }
      seenEnvs.push(env);
      return { code: 0, stdout: "Organization\n", stderr: "" };
    };
    const context = fakeContext({ cwd: root, env: { PATH: "/bin" }, exec });
    expect(await runCli(["info", "--account", "bob", "--json"], context)).toBe(0);
    expect(JSON.parse(context.out())).toMatchObject({ ok: true, mode: "organization" });
    expect(seenEnvs).toHaveLength(1);
    expect(seenEnvs[0]?.GH_TOKEN).toBe(BOB_TOKEN);
    expect(context.out() + context.err()).not.toContain(BOB_TOKEN);
  });

  it("rejects invalid logins and unsigned-in accounts without calling gh switch or leaking stderr", async () => {
    let called = false;
    const exec: Exec = () => {
      called = true;
      return { code: 1, stdout: BOB_TOKEN, stderr: `secret ${ALICE_TOKEN}` };
    };
    for (const login of ["--hostname", "a b", "a:b", "", "a".repeat(40)]) {
      const context = fakeContext({ cwd: trackTemp(), exec });
      expect(await runCli(["gh:pr:list", `--account=${login}`, "--json"], context)).toBe(1);
      expect(context.out()).toContain("not a login");
    }
    expect(called).toBe(false);

    const unsigned = fakeContext({ cwd: trackTemp(), exec });
    expect(await runCli(["gh:pr:list", "--account", "charlie", "--json"], unsigned)).toBe(1);
    expect(unsigned.out()).toContain("charlie");
    expect(unsigned.out() + unsigned.err()).not.toContain(BOB_TOKEN);
    expect(unsigned.out() + unsigned.err()).not.toContain(ALICE_TOKEN);
  });

  it("never changes the active account in a real child-process run, and cleans up", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vk-gh-accounts-"));
    created.push(dir);
    const fakeGh = path.join(dir, "fake-gh.mjs");
    const recordFile = path.join(dir, "record.json");
    const originalHosts = [
      "github.com:",
      "    user: alice",
      "    git_protocol: https",
      "    users:",
      "        alice:",
      "        bob:",
      "",
    ].join("\n");
    writeFileSync(
      fakeGh,
      [
        'import { appendFileSync } from "node:fs";',
        "const args = process.argv.slice(2);",
        `const tokens = { alice: ${JSON.stringify(ALICE_TOKEN)}, bob: ${JSON.stringify(BOB_TOKEN)} };`,
        'if (args[0] === "auth" && args[1] === "status" && args.includes("--json")) {',
        `  process.stdout.write(${JSON.stringify(jsonAccounts(false))});`,
        "  process.exit(0);",
        "}",
        'if (args[0] === "auth" && args[1] === "token") {',
        '  const user = args[args.indexOf("--user") + 1];',
        "  if (!tokens[user]) process.exit(1);",
        '  process.stdout.write(tokens[user] + "\\n");',
        "  process.exit(0);",
        "}",
        'if (args[0] === "pr" && args[1] === "list") {',
        `  appendFileSync(${JSON.stringify(recordFile)}, JSON.stringify({ args, tokenMatchesBob: process.env.GH_TOKEN === tokens.bob, tokenMatchesAlice: process.env.GH_TOKEN === tokens.alice }) + "\\n");`,
        `  process.stdout.write(JSON.stringify([${JSON.stringify(pull(7))}]));`,
        "  process.exit(0);",
        "}",
        "process.exit(1);",
      ].join("\n"),
    );

    const work = trackTemp({ ".git/HEAD": "" });
    const configDir = trackTemp({ "hosts.yml": originalHosts });
    const realHostsFile = path.join(configDir, "hosts.yml");
    const env: NodeJS.ProcessEnv = { ...process.env, GH_CONFIG_DIR: configDir };
    const exec: Exec = (file, args, cwd, input, timeoutMs, childEnv): ExecResult => {
      if (file === "git") {
        return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      }
      if (file === "gh") {
        return realExec(process.execPath, [fakeGh, ...args], cwd, input, timeoutMs, childEnv);
      }
      return { code: 1, stdout: "", stderr: "" };
    };

    const listed = fakeContext({ cwd: work, env, exec });
    expect(await runCli(["gh:account:list", "--json"], listed)).toBe(0);
    expect(listed.out() + listed.err()).not.toContain(ALICE_TOKEN);
    expect(listed.out() + listed.err()).not.toContain(BOB_TOKEN);

    const prs = fakeContext({ cwd: work, env, exec });
    expect(await runCli(["gh:pr:list", "--account", "bob", "--json"], prs)).toBe(0);
    expect(JSON.parse(prs.out())).toMatchObject({ ok: true, pulls: [{ number: 7 }] });
    expect(prs.out() + prs.err()).not.toContain(ALICE_TOKEN);
    expect(prs.out() + prs.err()).not.toContain(BOB_TOKEN);

    const recorded = JSON.parse(readFileSync(recordFile, "utf8").trim()) as {
      args: string[];
      tokenMatchesBob: boolean;
      tokenMatchesAlice: boolean;
    };
    expect(recorded.tokenMatchesBob).toBe(true);
    expect(recorded.tokenMatchesAlice).toBe(false);
    expect(recorded.args.join(" ")).not.toContain(BOB_TOKEN);
    expect(readFileSync(realHostsFile, "utf8")).toBe(originalHosts);
  });
});
