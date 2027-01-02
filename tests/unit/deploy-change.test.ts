// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { deployPreview, deployRollback, deployRun } from "../../src/commands/deploy-change.js";
import { deploySecretSet } from "../../src/commands/deploy-secret.js";
import { cloudflareChanges } from "../../src/deploy/cloudflare-changes.js";
import { isProduction } from "../../src/deploy/production.js";
import type { CliContext, DeployTarget } from "../../src/types/index.js";

const OLD = "11111111-1111-4111-8111-111111111111";
const NEW = "22222222-2222-4222-8222-222222222222";
const SPLIT = "33333333-3333-4333-8333-333333333333";
const FLAGS = { yes: false, json: false, dryRun: false, verbose: false };
const TARGET: DeployTarget = {
  provider: "cloudflare-workers",
  app: "shop",
  config: "wrangler.jsonc",
  environments: ["staging", "production"],
};
const HISTORY = [
  { created_on: "2026-01-01T00:00:00Z", versions: [{ version_id: OLD, percentage: 100 }] },
  {
    created_on: "2026-01-02T00:00:00Z",
    versions: [
      { version_id: SPLIT, percentage: 50 },
      { version_id: NEW, percentage: 50 },
    ],
  },
  { created_on: "2026-01-03T00:00:00Z", versions: [{ version_id: NEW, percentage: 100 }] },
];

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A repo with one target, and a pretend Git and Wrangler. */
function start({
  target = TARGET,
  env = {},
  interactive = true,
  branch = "feature/new-cart",
  dirty = false,
  answers = {},
}: {
  target?: object;
  env?: NodeJS.ProcessEnv;
  interactive?: boolean;
  branch?: string;
  dirty?: boolean;
  answers?: Record<string, { code?: number | null; stdout?: string; stderr?: string }>;
} = {}) {
  const cwd = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-deploy-change-")));
  folders.push(cwd);
  mkdirSync(path.join(cwd, ".git"));
  mkdirSync(path.join(cwd, ".vishwakarma"));
  writeFileSync(path.join(cwd, ".git/HEAD"), "");
  const config = { name: "demo", deployments: { shop: target } };
  writeFileSync(path.join(cwd, ".vishwakarma/vk.json"), JSON.stringify(config));
  const asked: string[] = [];
  const watched: string[] = [];
  const printed = { out: "", err: "" };
  const context: CliContext = {
    ...{ cwd, env: { PATH: "", ...env }, platform: "linux", interactive, home: cwd, isRoot: false },
    exec: (file, args) => {
      const line = [file, ...args].join(" ");
      if (file === "git") {
        const stdout = line.includes("status")
          ? dirty
            ? " M a.ts\n"
            : ""
          : line.includes("HEAD^{commit}")
            ? "abc1234def5678\n"
            : `${branch}\n`;
        return { code: 0, stdout, stderr: "" };
      }
      asked.push(line);
      const found = Object.entries(answers).find(([part]) => line.includes(part))?.[1];
      return { code: 0, stdout: "", stderr: "", ...found };
    },
    run: (command) => {
      watched.push(command.join(" "));
      return 0;
    },
    shell: () => 0,
    stdin: () => "",
    fetch: () => Promise.reject(new Error("no network in tests")),
    sleep: () => Promise.resolve(),
    stdout: (text) => {
      printed.out += text;
    },
    stderr: (text) => {
      printed.err += text;
    },
  };
  return { context, asked, watched, printed };
}

const answer = (typed: string, yes = true) => ({
  confirm: () => Promise.resolve(yes),
  ask: () => Promise.resolve(typed),
});
const history = { "deployments list": { stdout: JSON.stringify(HISTORY) } };

describe("production", () => {
  it("counts every name as production that does not clearly say otherwise", () => {
    for (const name of [undefined, "production", "prod", "live", "eu", "latest", "contest"]) {
      expect(isProduction(name)).toBe(true);
    }
    for (const name of ["staging", "Dev", "test-eu", "preview_2", "qa"]) {
      expect(isProduction(name)).toBe(false);
    }
  });

  it("deploys only when a person types the name of the app", async () => {
    const { context, watched, printed } = start();
    const wrong = await deployRun("shop", { env: "production" }, context, FLAGS, answer("yes"));
    expect(wrong.data).toEqual({ changed: false });
    expect(watched).toEqual([]);
    await deployRun("shop", { env: "production" }, context, FLAGS, answer("shop"));
    expect(watched).toEqual([
      "wrangler deploy --strict --message feature/new-cart at abc1234 --config wrangler.jsonc --env production",
    ]);
    expect(printed.err).toContain("run wrangler deploy");
  });

  it("is not reached with --yes, without a terminal, or with --json", async () => {
    const words = ["deploy:run", "--env", "production", "--yes"];
    const none = start({ interactive: false });
    expect(await runCli(words, none.context)).not.toBe(0);
    expect(none.printed.err).toMatch(/needs a person in a terminal/);
    const json = start();
    expect(await runCli([...words, "--json"], json.context)).not.toBe(0);
    expect([...none.watched, ...json.watched]).toEqual([]);
  });

  it.each(["CLAUDECODE", "ANTIGRAVITY_AGENT", "BRK_AGENT"])(
    "refuses an agent that sets %s, for each change",
    async (name) => {
      const { context, watched, asked } = start({ env: { [name]: "1" }, answers: history });
      const place = { env: "production" };
      const all = answer("shop");
      await expect(deployRun("shop", place, context, FLAGS, all)).rejects.toThrow(/a person/);
      await expect(deployRollback("shop", place, context, FLAGS, all)).rejects.toThrow(/a person/);
      await expect(deployPreview("shop", place, context, FLAGS, all)).rejects.toThrow(/a person/);
      await expect(
        deploySecretSet("KEY", "shop", { env: "staging" }, context, FLAGS, all),
      ).rejects.toThrow(/a person/);
      expect(watched).toEqual([]);
      expect(asked.filter((line) => line.includes("upload"))).toEqual([]);
    },
  );

  it("only gets what is committed", async () => {
    const { context, watched } = start({ dirty: true });
    await expect(
      deployRun("shop", { env: "production" }, context, FLAGS, answer("shop")),
    ).rejects.toThrow(/Commit your changes first/);
    expect(watched).toEqual([]);
  });
});

describe("deploying", () => {
  it("never guesses the environment", async () => {
    const { context, printed } = start();
    expect(await runCli(["deploy:run", "--yes"], context)).not.toBe(0);
    expect(printed.err).toMatch(/--env and one of: staging, production/);
  });

  it("deploys staging with --yes, and says when files are not committed", async () => {
    const { context, watched, printed } = start({ interactive: false, dirty: true });
    expect(await runCli(["deploy:run", "--env", "staging", "--yes"], context)).toBe(0);
    expect(watched).toHaveLength(1);
    expect(printed.err).toMatch(/not committed are deployed too/);
  });

  it("shows the exact command with --dry-run and starts nothing", async () => {
    const { context, watched, printed } = start({ interactive: false });
    const words = ["deploy:run", "--env", "production", "--dry-run", "--json"];
    expect(await runCli(words, context)).toBe(0);
    expect(JSON.parse(printed.out)).toMatchObject({
      dryRun: true,
      command: expect.stringContaining("wrangler deploy --strict") as string,
    });
    expect(watched).toEqual([]);
  });

  it("says when Wrangler fails or is missing", async () => {
    const { context } = start();
    const run = (code: number | null) =>
      deployRun("shop", { env: "staging" }, { ...context, run: () => code }, FLAGS, answer(""));
    await expect(run(1)).rejects.toThrow(/ended with code 1/);
    await expect(run(null)).rejects.toThrow(/vk machine install wrangler/);
  });

  it("refuses a provider that vk only reads, and a target without a config file", async () => {
    const other = start({
      target: { provider: "digitalocean-app-platform", app: "shop", environments: [] },
    });
    await expect(deployRun("shop", {}, other.context, FLAGS, answer("shop"))).rejects.toThrow(
      /only read/,
    );
    const bare = start({ target: { provider: "cloudflare-workers", app: "shop" } });
    await expect(deployRun("shop", {}, bare.context, FLAGS, answer("shop"))).rejects.toThrow(
      /names no config file/,
    );
  });
});

describe("a preview", () => {
  it("gives the address of the branch", async () => {
    const stdout =
      "Version Preview URL: https://2222-shop.me.workers.dev\nVersion Preview Alias URL: https://feature-new-cart-shop.me.workers.dev\n";
    const { context, asked } = start({ answers: { upload: { stdout } } });
    const result = await deployPreview("shop", { env: "staging" }, context, FLAGS, answer(""));
    expect(result.data).toMatchObject({
      url: "https://feature-new-cart-shop.me.workers.dev",
      alias: "feature-new-cart",
    });
    expect(asked[0]).toContain("versions upload --preview-alias feature-new-cart");
  });

  it("warns that a preview of production uses its data", async () => {
    const { context, printed } = start({ interactive: false });
    await runCli(["deploy:preview", "--env", "production", "--dry-run"], context);
    expect(printed.err).toMatch(/data and the secrets of production/);
  });

  it("hides tokens when the upload fails", async () => {
    const stderr = `bad token ghp_${"a".repeat(36)}`;
    const { context } = start({ answers: { upload: { code: 1, stderr } } });
    await expect(
      deployPreview("shop", { env: "staging" }, context, FLAGS, answer("")),
    ).rejects.toThrow(/^(?!.*ghp_a).*bad token/);
  });

  it("makes a short and safe name from any branch", () => {
    const name = (branch: string) => cloudflareChanges.aliasOf(branch, TARGET, "staging");
    expect(name("feature/111-Deploy & run")).toBe("feature-111-deploy-run");
    expect(name("42")).toBeNull();
    const long = `feature/${"very-long-".repeat(10)}`;
    const [first, second] = [name(`${long}a`), name(`${long}b`)];
    expect(first).not.toBe(second);
    expect(`${first ?? ""}-shop-staging`.length).toBeLessThanOrEqual(63);
  });

  it("does not hand characters of a branch to the shell", async () => {
    const { context, asked } = start({ branch: "feature/a&calc" });
    await deployPreview("shop", { env: "staging" }, context, FLAGS, answer(""));
    expect(asked[0]).toContain("feature/a-calc at abc1234");
  });
});

describe("a rollback", () => {
  it("goes to the last version that ran alone, and says that data stays", async () => {
    const { context, watched } = start({ answers: history });
    const result = await deployRollback("shop", { env: "staging" }, context, FLAGS, answer(""));
    expect(watched[0]).toContain(`wrangler rollback ${OLD} `);
    expect(result.data).toMatchObject({ from: [NEW], to: OLD });
    expect(result.text.join()).toMatch(/D1.*stay as they are/);
  });

  it("takes a version by its id, and refuses anything else", async () => {
    const { context, watched } = start({ answers: history });
    const to = (version: string) =>
      deployRollback("shop", { env: "staging", to: version }, context, FLAGS, answer(""));
    await to(SPLIT);
    expect(watched[0]).toContain(SPLIT);
    await expect(to("latest")).rejects.toThrow(/full id/);
    await expect(to(NEW)).rejects.toThrow(/already runs/);
  });

  it("says when there is nothing to go back to", async () => {
    const only = { "deployments list": { stdout: JSON.stringify(HISTORY.slice(0, 1)) } };
    const { context } = start({ answers: only });
    await expect(
      deployRollback("shop", { env: "staging" }, context, FLAGS, answer("")),
    ).rejects.toThrow(/no earlier version/);
    const broken = start({ answers: { "deployments list": { code: 1, stderr: "not signed in" } } });
    await expect(
      deployRollback("shop", { env: "staging" }, broken.context, FLAGS, answer("")),
    ).rejects.toThrow(/not signed in/);
    expect(() => cloudflareChanges.parseHistory("hello")).toThrow(/unknown answer/);
  });
});

describe("secrets", () => {
  it("lists names only", async () => {
    const stdout = JSON.stringify([
      { name: "B_KEY", type: "secret_text", text: "x1y2" },
      { name: "A" },
    ]);
    const { context, printed } = start({ answers: { "secret list": { stdout } } });
    expect(await runCli(["deploy:secret", "list", "--env", "staging", "--json"], context)).toBe(0);
    expect(JSON.parse(printed.out)).toMatchObject({ secrets: ["A", "B_KEY"] });
    expect(printed.out).not.toContain("x1y2");
  });

  it("does not show an answer that it does not know", async () => {
    const { context, printed } = start({ answers: { "secret list": { stdout: "value=x1y2" } } });
    expect(await runCli(["deploy:secret", "list", "--env", "staging"], context)).not.toBe(0);
    expect(printed.out + printed.err).not.toContain("x1y2");
  });

  it("lets Wrangler ask for the value, and never has it", async () => {
    const { context, watched, asked } = start();
    const place = { env: "staging" };
    await deploySecretSet("API_KEY", "shop", place, context, FLAGS, answer(""));
    expect(watched).toEqual(["wrangler secret put API_KEY --config wrangler.jsonc --env staging"]);
    expect(asked).toEqual([]);
    await expect(
      deploySecretSet("API-KEY=1", "shop", place, context, FLAGS, answer("")),
    ).rejects.toThrow(/only letters/);
  });

  it("needs a terminal", async () => {
    const { context, watched, printed } = start({ interactive: false });
    const words = ["deploy:secret", "set", "KEY", "--env", "staging", "--yes"];
    expect(await runCli(words, context)).not.toBe(0);
    expect(printed.err).toMatch(/person in a terminal/);
    expect(watched).toEqual([]);
  });
});
