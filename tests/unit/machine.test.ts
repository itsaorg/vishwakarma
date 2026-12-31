// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { machine } from "../../src/commands/machine.js";
import { machineSsh } from "../../src/commands/machine-ssh.js";
import { keyFiles } from "../../src/ssh/setup.js";
import type { CliContext, GlobalOptions, SshStep } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

// A full disk on the machine that runs the tests must not count.
vi.mock("../../src/provisioner/disk.js", async (original) => ({
  ...(await original<typeof import("../../src/provisioner/disk.js")>()),
  freeBytes: () => 500 * 1024 ** 3,
}));

const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };
const yes = { ...options, yes: true };
const dry = { ...options, dryRun: true };

describe("vk machine install and update", () => {
  /** A Windows machine with winget, where `gh` is there and `uv` is not. */
  const windows = (overrides: Partial<CliContext> = {}) => {
    const ran: string[][] = [];
    const context = fakeContext({
      platform: "win32",
      env: { PATH: tempTree({ "winget.exe": "", "gh.exe": "" }) },
      run: (command) => {
        ran.push(command);
        return 0;
      },
      ...overrides,
    });
    return { context, ran };
  };
  const never = () => Promise.reject(new Error("must not ask"));

  it("prints the plan as JSON with --dry-run, and runs nothing", async () => {
    const { context, ran } = windows();
    expect(await runCli(["machine", "install", "gh", "uv", "--dry-run", "--json"], context)).toBe(
      0,
    );
    const result = JSON.parse(context.out()) as { results: { id: string; status: string }[] };
    expect(result.results.map(({ id, status }) => [id, status])).toEqual([
      ["gh", "present"],
      ["uv", "planned"],
    ]);
    expect(ran).toEqual([]);
  });

  it("takes the base set and the tools of the repo", async () => {
    const { context } = windows({
      cwd: tempTree({ ".vishwakarma/vk.json": { name: "a", tools: ["postman"] } }),
    });
    const plan = async (...ids: string[]) => {
      const { data } = await machine("install", { ids, profile: "base" }, context, dry, never);
      return (data.results as { id: string }[]).map(({ id }) => id);
    };
    const base = ["node", "git", "git-flow", "gh", "uv", "python"];
    expect(await plan()).toEqual([...base, "barbarik", "postman"]);
    context.env.CI = "true";
    expect(await plan()).toEqual([...base, "postman"]);
    expect(await plan("barbarik")).toEqual(["node", "barbarik"]);
  });

  it("needs --yes without a terminal, and refuses an unknown profile", async () => {
    const { context } = windows();
    await expect(
      machine("install", { ids: ["uv"], profile: "base" }, context, options, never),
    ).rejects.toThrow(/Pass --yes to install/);
    await expect(
      machine("install", { ids: [], profile: "huge" }, context, yes, never),
    ).rejects.toThrow(/not a profile/);
  });

  it("asks once, only about what is missing", async () => {
    const { context, ran } = windows({ interactive: true });
    const request = { ids: ["gh", "uv"], profile: "base" };
    const confirm = vi.fn(() => Promise.resolve(false));
    const no = await machine("install", request, context, options, confirm);
    expect(confirm).toHaveBeenCalledExactlyOnceWith("Install uv?");
    expect(no.text).toEqual(["Nothing was changed."]);
    expect(ran).toEqual([]);
    await machine("install", request, context, options, () => Promise.resolve(true));
    expect(ran).toHaveLength(1);
    const none = await machine(
      "install",
      { ids: ["gh"], profile: "base" },
      context,
      options,
      never,
    );
    expect(none.text).toEqual(["Everything is already installed."]);
    const old = await machine("update", { ids: ["uv"], profile: "base" }, context, options, never);
    expect(old.text).toEqual(["Nothing to update."]);
  });

  it("exits with 1 when a tool fails, and updates only the tools it was given", async () => {
    const { context } = windows({ run: () => 1 });
    expect(await runCli(["machine", "install", "uv", "--yes"], context)).toBe(1);
    expect(context.out()).toMatch(/❌ uv: failed, winget install .* failed with exit code 1/);
    const update = windows();
    expect(await runCli(["machine", "update", "kaggle", "--json", "--yes"], update.context)).toBe(
      0,
    );
    expect(update.context.out()).toMatch(/"id":"kaggle","status":"missing"/);
    expect(update.context.out()).not.toContain('"uv"');
  });
});

describe("vk machine ssh", () => {
  const PUBLIC = "ssh-ed25519 AAAAkey";
  const never = {
    text: () => Promise.reject(new Error("must not ask")),
    confirm: () => Promise.reject(new Error("must not ask")),
  };

  /** A machine that remembers git settings, agent keys and GitHub keys. */
  function computer(
    state: {
      git?: Record<string, string>;
      agent?: number | null;
      gh?: number | null;
      scopes?: boolean;
      fail?: string;
    } = {},
    overrides: Partial<CliContext> = {},
  ) {
    const git = new Map(Object.entries(state.git ?? {}));
    const github = { "user/keys": "", "user/ssh_signing_keys": "" };
    const ran: string[][] = [];
    let agentKeys = "";
    const answer = (code: number | null, stdout = "") => ({ code, stdout, stderr: "" });
    const context = fakeContext({
      platform: "linux",
      exec: (file, args) => {
        if (file === "git") {
          const value = git.get(args[3] ?? "");
          return value === undefined ? answer(1) : answer(0, `${value}\n`);
        }
        if (file === "ssh-add") return answer(state.agent ?? (agentKeys ? 0 : 1), agentKeys);
        if (file === "ssh-keygen") return answer(0, "256 SHA256:abc me (ED25519)");
        if (args[0] === "auth") return answer(state.gh === undefined ? 0 : state.gh, "token gho_x");
        return state.scopes === false
          ? answer(1)
          : answer(0, github[args[2] as keyof typeof github]);
      },
      run: (command) => {
        ran.push(command);
        const [file, ...args] = command;
        if (file === state.fail) return 1;
        if (file === "git") git.set(args[2] ?? "", args[3] ?? "");
        if (file === "ssh-add") agentKeys = "256 SHA256:abc me (ED25519)";
        if (file === "ssh-keygen") {
          const secret = args[args.indexOf("-f") + 1] ?? "";
          writeFileSync(secret, "PRIVATE");
          writeFileSync(`${secret}.pub`, `${PUBLIC} me@example.com\n`);
        }
        if (file === "gh") {
          github[args.at(-1) === "signing" ? "user/ssh_signing_keys" : "user/keys"] +=
            `${PUBLIC}\n`;
        }
        return 0;
      },
      ...overrides,
    });
    return { context, ran, git };
  }
  const states = (result: { data: Record<string, unknown> }) =>
    (result.data.steps as SshStep[]).map(({ state }) => state);
  const me = { name: "Me", email: "me@example.com" };

  it("sets everything up once, then has nothing left to do", async () => {
    const { context, ran, git } = computer();
    const first = await machineSsh(me, context, yes, never);
    expect(states(first)).toEqual(Array(6).fill("done"));
    expect(first.data.complete).toBe(true);
    expect(first.warnings?.[0]).toMatch(/no passphrase/);
    expect(git.get("user.signingkey")).toBe(keyFiles(context.home).open.replaceAll("\\", "/"));
    expect(git.get("commit.gpgsign")).toBe("true");
    const count = ran.length;
    const second = await machineSsh({}, context, yes, never);
    expect(states(second)).toEqual(Array(6).fill("ok"));
    expect(ran).toHaveLength(count);
    expect(second.warnings).toEqual([]);
  });

  it("shows every step with --dry-run and changes nothing", async () => {
    const { context, ran } = computer();
    const args = ["machine", "ssh", "--name", "Me", "--email", me.email, "--dry-run"];
    expect(await runCli(args, context)).toBe(0);
    expect(context.out()).toMatch(/ssh-keygen -t ed25519[\s\S]*ssh-add[\s\S]*gpg\.format ssh/);
    expect(context.out().match(/gh ssh-key add/g)).toHaveLength(2);
    expect(ran).toEqual([]);
    expect(existsSync(path.join(context.home, ".ssh"))).toBe(false);
  });

  it("never overwrites a key, or half of one", async () => {
    for (const file of ["id_ed25519", "id_ed25519.pub"]) {
      const home = tempTree({ [`.ssh/${file}`]: "MINE" });
      const { context, ran } = computer({}, { home });
      const result = await machineSsh(me, context, yes, never);
      expect(states(result)[0]).toBe("manual");
      expect(ran.map(([command]) => command)).not.toContain("ssh-keygen");
      expect(readFileSync(path.join(home, ".ssh", file), "utf8")).toBe("MINE");
      expect(result.exitCode).toBe(1);
    }
    const home = tempTree({ ".ssh/id_ed25519": "MINE", ".ssh/id_ed25519.pub": PUBLIC });
    const { context } = computer({}, { home });
    expect(states(await machineSsh(me, context, yes, never))[0]).toBe("ok");
    expect(readFileSync(path.join(home, ".ssh/id_ed25519"), "utf8")).toBe("MINE");
  });

  it("never prints the private key or what gh says", async () => {
    const { context } = computer();
    await runCli(["machine", "ssh", "--email", me.email, "--name", "Me", "--yes"], context);
    expect(context.out() + context.err()).not.toMatch(/PRIVATE|gho_/);
  });

  it("keeps a signing setup that is already there", async () => {
    const { context, git } = computer({ git: { "user.signingkey": "ABCD" } });
    const result = await machineSsh(me, context, yes, never);
    expect(states(result)[3]).toBe("manual");
    expect(git.get("user.signingkey")).toBe("ABCD");
    expect(git.has("commit.gpgsign")).toBe(false);
  });

  it("tells the person which step is theirs", async () => {
    const run = async (state: object, overrides = {}) =>
      (await machineSsh(me, computer(state, overrides).context, dry, never)).text.join("\n");
    expect(await run({ agent: 2 })).toMatch(/ssh-agent -s/);
    expect(await run({ agent: 2 }, { platform: "win32" })).toMatch(/Start-Service ssh-agent/);
    expect(await run({ gh: 1 })).toMatch(/Run: gh auth login/);
    expect(await run({ gh: null })).toMatch(/vk machine install gh/);
    expect(await run({ scopes: false })).toMatch(/gh auth refresh .*admin:ssh_signing_key/);
    expect(await run({}, { platform: "darwin" })).toMatch(/--apple-use-keychain/);
    const nameless = await machineSsh({}, computer().context, dry, never);
    expect(states(nameless).slice(0, 3)).toEqual(["manual", "todo", "manual"]);
  });

  it("stops the steps that need the key when it could not be made", async () => {
    const { context, ran } = computer({ fail: "ssh-keygen" });
    const result = await machineSsh(me, context, yes, never);
    expect(states(result)).toEqual(["failed", "failed", "done", "failed", "failed", "failed"]);
    expect(result.exitCode).toBe(1);
    expect(ran.map(([file]) => file)).toEqual(["ssh-keygen", "git", "git"]);
  });

  it("names the missing GitHub permission when adding the key fails", async () => {
    const { context } = computer({ fail: "gh" });
    const result = await machineSsh(me, context, yes, never);
    expect(states(result).slice(4)).toEqual(["manual", "manual"]);
    expect(result.text.join("\n")).toMatch(/admin:public_key/);
  });

  it("asks a person for what it needs, and lets ssh-keygen ask for the passphrase", async () => {
    const { context, ran } = computer({}, { interactive: true });
    const text = vi.fn((label: string) => Promise.resolve(/email/.test(label) ? me.email : "Me"));
    const no = await machineSsh({}, context, options, {
      text,
      confirm: () => Promise.resolve(false),
    });
    expect(no.text).toEqual(["Nothing was changed."]);
    expect(text).toHaveBeenCalledTimes(2);
    expect(ran).toEqual([]);
    await machineSsh({}, context, options, { text, confirm: () => Promise.resolve(true) });
    expect(ran[0]?.[0]).toBe("ssh-keygen");
    expect(ran[0]).not.toContain("-N");
  });

  it("refuses a wrong email, and a run nobody can confirm", async () => {
    await expect(machineSsh({ email: "-oops" }, computer().context, yes, never)).rejects.toThrow(
      /valid email/,
    );
    await expect(machineSsh(me, computer().context, options, never)).rejects.toThrow(/--yes/);
  });
});
