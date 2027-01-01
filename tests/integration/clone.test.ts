// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { cloneRepo } from "../../src/commands/clone.js";
import { fakeContext, tempTree } from "../helpers.js";
import { commit, git, setup, type Setup } from "./git-repo.js";

const FLAGS = { yes: false, json: false, dryRun: false, verbose: false };
let repo: Setup;
let home: string;
const clone = (...args: string[]) => repo.vk(["vcs", "clone", ...args], home);
const message = (answer: Awaited<ReturnType<typeof clone>>) => answer.data.error?.message;

// Git takes this address for the bare repo, so nothing goes over the network.
beforeEach(() => {
  repo = setup("remote");
  home = tempTree();
  const real = `file:///${(repo.origin ?? "").replaceAll("\\", "/").replace(/^\//, "")}`;
  const config = path.join(home, "..", "clone.gitconfig");
  const user = "[user]\n\tname = Test\n\temail = test@example.com\n";
  writeFileSync(config, `${user}[url "${real}"]\n\tinsteadOf = https://github.com/acme/app.git\n`);
  process.env.GIT_CONFIG_GLOBAL = config;
});

/** Adds files to develop on the remote. */
function publish(files: Record<string, object | string>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(repo.root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  }
  commit(repo.root, "more");
  git(repo.root, "push", "-q", "origin", "develop");
}

describe("vk vcs clone", () => {
  it("clones by name, starts on develop, and sets up the hooks and the template", async () => {
    const template = ".github/COMMIT_TEMPLATE/commit.txt";
    publish({
      ".vishwakarma/vk.json": { name: "app", tasks: { setup: ["node evil.js"] } },
      [template]: "feat: x\n",
    });
    const { code, data } = await clone("acme/app");
    expect([code, data]).toMatchObject([
      0,
      {
        folder: path.join(home, "app"),
        branch: "develop",
        hooks: ["pre-commit", "pre-push"],
        setup: { commands: ["node evil.js"], ran: false },
        next: ["cd app", "vk setup"],
      },
    ]);
    const root = path.join(home, "app");
    expect(git(root, "rev-parse", "--abbrev-ref", "@{upstream}")).toBe("origin/develop");
    expect(git(root, "config", "--local", "commit.template")).toBe(template);
    expect(readFileSync(path.join(root, ".git/hooks/pre-push"), "utf8")).toContain("vk hook run");
    expect(git(root, "status", "--porcelain")).toBe("");
  });

  it("adds no guard to a repo that has no vk.json, or that uses Husky", async () => {
    publish({ "package.json": { name: "app" } });
    expect((await clone("https://github.com/acme/app.git", "one")).data).toMatchObject({
      hooks: [],
      next: ["cd one", "npm install"],
    });
    publish({
      "package.json": { devDependencies: { husky: "9" }, scripts: { setup: "x" } },
      ".vishwakarma/vk.json": { name: "app" },
    });
    expect((await clone("acme/app", "a b")).data).toMatchObject({
      hooks: [],
      next: ['cd "a b"', "npm run setup"],
    });
  });

  it("starts on the branch that was asked for", async () => {
    expect((await clone("acme/app", "--branch", "main")).data.branch).toBe("main");
    expect(message(await clone("acme/app", "x", "--branch", "a..b"))).toMatch(/not the name/);
  });

  it("keeps a clone whose config is broken, and says so", async () => {
    publish({ ".vishwakarma/vk.json": "{" });
    const { code, data } = await clone("acme/app");
    expect([code, data.branch]).toEqual([0, "develop"]);
    expect(data.warnings).toEqual([expect.stringContaining("not set up")]);
  });

  it("never touches a folder with files, and leaves nothing when it fails", async () => {
    mkdirSync(path.join(home, "app"));
    writeFileSync(path.join(home, "app", "mine"), "1");
    expect(await clone("acme/app")).toMatchObject({ code: 2 });
    expect(readdirSync(path.join(home, "app"))).toEqual(["mine"]);
    process.env.GIT_ALLOW_PROTOCOL = "file";
    try {
      expect(message(await clone("https://example.invalid/acme/lost.git"))).toMatch(/not clone/);
    } finally {
      delete process.env.GIT_ALLOW_PROTOCOL;
    }
    expect(existsSync(path.join(home, "lost"))).toBe(false);
  });

  it("takes only safe addresses, and changes nothing with --dry-run", async () => {
    const bad = [
      "app",
      "acme/..",
      "-u/x",
      "ext::sh -c x",
      "file:///x/y",
      "ssh://-oProxyCommand=x/y",
    ];
    for (const source of [...bad, "http://github.com/acme/app"]) {
      expect(message(await clone("--", source)), source).toMatch(/is not a repo/);
    }
    for (const user of ["me:secret", "ghp_abc"]) {
      const text = message(await clone(`https://${user}@github.com/acme/app`));
      expect(text).toMatch(/holds a password/);
      expect(text).not.toContain(user);
    }
    const dry = await clone("git@github.com:acme/app.git", "--dry-run");
    expect(dry).toMatchObject({ code: 0, data: { folder: path.join(home, "app"), dryRun: true } });
    expect(existsSync(path.join(home, "app"))).toBe(false);
  });

  it("runs the setup only after a yes from a person", async () => {
    publish({ ".vishwakarma/vk.json": { name: "app", tasks: { setup: ["do it"] } } });
    for (const yes of [false, true]) {
      const ran: string[] = [];
      const asked: string[] = [];
      const context = fakeContext({
        cwd: home,
        interactive: true,
        exec: (await import("../../src/util/exec.js")).exec,
        run: (await import("../../src/util/run.js")).run,
        shell: (command, cwd) => ran.push(`${path.basename(cwd)}: ${command}`) * 0,
      });
      const request = { source: "acme/app", folder: yes ? "yes" : "no" };
      const { data } = await cloneRepo(request, context, FLAGS, (text) => {
        asked.push(text);
        return Promise.resolve(yes);
      });
      expect(asked).toEqual(["Run the setup of app? It runs: do it"]);
      expect(ran).toEqual(yes ? ["yes: do it"] : []);
      expect(data.next).toEqual(yes ? ["cd yes"] : ["cd no", "vk setup"]);
    }
  });
});
