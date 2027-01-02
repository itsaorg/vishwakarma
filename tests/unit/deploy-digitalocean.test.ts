// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { parseConfig } from "../../src/config/load.js";
import {
  digitalOceanAppPlatform,
  parseAppSpec,
} from "../../src/deploy/digitalocean-app-platform.js";
import { getDeployProvider } from "../../src/deploy/providers.js";
import type { CliContext, Exec, ExecResult } from "../../src/types/index.js";

const APP_UUID = "f81d4fae-7dec-11d0-a765-00a0c91e6bf6";
const WORK_UUID = "11111111-2222-3333-4444-555555555555";
const createdDirs: string[] = [];

function makeTempDir(files: Record<string, unknown> = {}): string {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-deploy-do-")));
  createdDirs.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
  return root;
}

function makeContext(
  cwd: string,
  overrides: Partial<CliContext> = {},
): CliContext & { out: () => string; err: () => string } {
  let out = "";
  let err = "";
  const home = makeTempDir();
  return {
    cwd,
    env: { PATH: "" },
    platform: process.platform,
    interactive: false,
    exec: () => ({ code: 1, stdout: "", stderr: "" }),
    run: () => 0,
    shell: () => 0,
    stdin: () => "",
    fetch: () => Promise.reject(new Error("no network in tests")),
    sleep: () => Promise.resolve(),
    home,
    isRoot: false,
    stdout: (text) => {
      out += text;
    },
    stderr: (text) => {
      err += text;
    },
    ...overrides,
    out: () => out,
    err: () => err,
  };
}

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("digitalocean-app-platform schema and registry", () => {
  it("registers the provider with context support", () => {
    const provider = getDeployProvider("digitalocean-app-platform");
    expect(provider).toBe(digitalOceanAppPlatform);
    expect(provider.command).toBe("doctl");
    expect(provider.supportsContext).toBe(true);
  });

  it("accepts valid targets with optional doctl context and rejects unsafe contexts", () => {
    const parsed = parseConfig(
      {
        name: "demo",
        deployments: {
          web: {
            provider: "digitalocean-app-platform",
            app: "demo-web",
            config: ".do/app.yaml",
            context: "work.prod_1",
          },
        },
      },
      "vk.json",
    );
    expect(parsed.deployments).toEqual({
      web: {
        provider: "digitalocean-app-platform",
        app: "demo-web",
        config: ".do/app.yaml",
        context: "work.prod_1",
        environments: [],
      },
    });

    for (const badContext of ["-default", "work&calc", "org/prod", "ctx\nnext", "a b"]) {
      expect(() =>
        parseConfig(
          {
            name: "demo",
            deployments: {
              web: {
                provider: "digitalocean-app-platform",
                app: "demo-web",
                context: badContext,
              },
            },
          },
          "vk.json",
        ),
      ).toThrow(/deployments\.web\.context/);
    }
  });
});

describe("digitalocean-app-platform app spec detection", () => {
  it("parses top-level name, quotes, comments and ignores nested names", () => {
    expect(
      parseAppSpec(`\uFEFF# App spec
services:
  - name: nested-service
name: "demo-app" # inline comment
`),
    ).toEqual({ name: "demo-app", isAppSpec: true });

    expect(parseAppSpec("name: 'o''reilly-app'\nregion: nyc\n")).toEqual({
      name: "o'reilly-app",
      isAppSpec: true,
    });

    expect(parseAppSpec("name: plain-yaml\nfoo: bar\n")).toEqual({
      name: "plain-yaml",
      isAppSpec: false,
    });
  });

  it("prefers .do/app.yaml over .do/app.yml and root app.yaml", () => {
    const root = makeTempDir({
      ".do/app.yaml": "name: from-do-yaml\nservices:\n  - name: web\n",
      ".do/app.yml": "name: from-do-yml\n",
      "app.yaml": "name: from-root-yaml\nservices:\n  - name: api\n",
    });
    expect(digitalOceanAppPlatform.detect(root)).toEqual({
      name: "from-do-yaml",
      target: {
        provider: "digitalocean-app-platform",
        app: "from-do-yaml",
        config: ".do/app.yaml",
        environments: [],
      },
    });
  });

  it("ignores root app.yaml that does not look like a DigitalOcean App Spec", () => {
    const root = makeTempDir({
      "app.yaml": "name: unrelated\nruntime: python312\n",
    });
    expect(digitalOceanAppPlatform.detect(root)).toBeNull();

    const validRoot = makeTempDir({
      "app.yaml": "name: my-site\nstatic_sites:\n  - name: web\n",
    });
    expect(digitalOceanAppPlatform.detect(validRoot)).toEqual({
      name: "my-site",
      target: {
        provider: "digitalocean-app-platform",
        app: "my-site",
        config: "app.yaml",
        environments: [],
      },
    });
  });

  it("rejects explicit config paths outside the repo", () => {
    const root = makeTempDir();
    expect(() => digitalOceanAppPlatform.detect(root, "../outside.yaml")).toThrow(
      /must be inside the repo/,
    );
  });
});

describe("vk deploy:init for DigitalOcean App Platform", () => {
  it("writes a target with optional --context, supports --dry-run and updates idempotently", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": { name: "demo", tools: ["doctl"] },
      ".do/app.yaml": "name: Demo_App\nservices:\n  - name: web\n",
    });
    const configPath = path.join(cwd, ".vishwakarma", "vk.json");
    const calls: string[] = [];
    const exec: Exec = (file, args) => {
      calls.push([file, ...args].join(" "));
      return { code: 0, stdout: "", stderr: "" };
    };

    const dry = makeContext(cwd, { exec });
    expect(
      await runCli(
        [
          "deploy:init",
          "--provider",
          "digitalocean-app-platform",
          "--context",
          "work",
          "--dry-run",
          "--json",
        ],
        dry,
      ),
    ).toBe(0);
    expect(JSON.parse(dry.out())).toMatchObject({
      ok: true,
      dryRun: true,
      created: true,
      name: "demo-app",
      target: {
        provider: "digitalocean-app-platform",
        app: "Demo_App",
        config: ".do/app.yaml",
        context: "work",
        environments: [],
      },
    });

    const write = makeContext(cwd, { exec });
    expect(await runCli(["deploy:init", "--context", "work", "--yes", "--json"], write)).toBe(0);
    expect(JSON.parse(readFileSync(configPath, "utf8"))).toEqual({
      name: "demo",
      tools: ["doctl"],
      deployments: {
        "demo-app": {
          provider: "digitalocean-app-platform",
          app: "Demo_App",
          config: ".do/app.yaml",
          context: "work",
          environments: [],
        },
      },
    });

    const again = makeContext(cwd, { exec });
    expect(await runCli(["deploy:init", "--context", "work", "--yes", "--json"], again)).toBe(0);
    expect(JSON.parse(again.out())).toMatchObject({ ok: true, created: false, updated: false });

    const switchCtx = makeContext(cwd, { exec });
    expect(
      await runCli(["deploy:init", "--context", "personal", "--yes", "--json"], switchCtx),
    ).toBe(0);
    expect(JSON.parse(switchCtx.out())).toMatchObject({ ok: true, created: false, updated: true });
    expect(
      (
        JSON.parse(readFileSync(configPath, "utf8")) as {
          deployments: Record<string, { context?: string }>;
        }
      ).deployments["demo-app"]?.context,
    ).toBe("personal");
    expect(calls).toEqual([]);
  });

  it("rejects --context for providers that do not support contexts", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": { name: "demo" },
      "wrangler.toml": 'name = "edge-api"\n',
    });
    const ctx = makeContext(cwd);
    expect(await runCli(["deploy:init", "--context", "work", "--yes", "--json"], ctx)).toBe(1);
    expect(ctx.err()).toMatch(/does not support --context/);
  });
});

describe("vk deploy:list for DigitalOcean App Platform", () => {
  it("resolves app names via doctl contexts without switching the active context or deploying", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          personal: {
            provider: "digitalocean-app-platform",
            app: "demo-web",
            config: ".do/app.yaml",
            context: "personal",
            environments: [],
          },
          work: {
            provider: "digitalocean-app-platform",
            app: WORK_UUID,
            context: "work",
            environments: [],
          },
        },
      },
    });
    const calls: string[][] = [];
    const exec: Exec = (file, args): ExecResult => {
      calls.push([file, ...args]);
      if (args[0] === "apps" && args[1] === "list") {
        return {
          code: 0,
          stdout: JSON.stringify([{ id: APP_UUID, spec: { name: "demo-web" } }]),
          stderr: "",
        };
      }
      if (args[0] === "apps" && args[1] === "list-deployments") {
        const isWork = args.includes(WORK_UUID);
        return {
          code: 0,
          stdout: JSON.stringify([
            {
              id: isWork ? "work-old" : "pers-old",
              phase: "SUPERSEDED",
              cause: "manual redeploy",
              created_at: "2026-01-01T00:00:00Z",
              cause_details: {
                digitalocean_user_action: { email: "ops@example.com" },
              },
            },
            {
              id: isWork ? "work-new" : "pers-new",
              phase: "ACTIVE",
              cause: "GIT_PUSH",
              created_at: "2026-01-02T00:00:00Z",
              cause_details: {
                git_push: {
                  branch: "main",
                  user_name: "octocat",
                  commit_message: "Ship token=supersecret123",
                },
              },
            },
          ]),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: "unexpected command" };
    };

    const jsonCtx = makeContext(cwd, { exec });
    expect(await runCli(["deploy:list", "--json"], jsonCtx)).toBe(0);
    const parsed = JSON.parse(jsonCtx.out()) as {
      ok: boolean;
      targets: {
        name: string;
        context: string | null;
        environments: { versions: Record<string, unknown>[] }[];
      }[];
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.targets).toMatchObject([
      {
        name: "personal",
        provider: "digitalocean-app-platform",
        app: "demo-web",
        context: "personal",
        environments: [
          {
            environment: null,
            app: "demo-web",
            error: null,
            versions: [
              {
                id: "pers-new",
                number: null,
                createdAt: "2026-01-02T00:00:00Z",
                author: "octocat",
                message: "Ship token=[hidden]",
                tag: "main",
                active: true,
                percentage: 100,
                source: "ACTIVE",
              },
              {
                id: "pers-old",
                number: null,
                author: "ops@example.com",
                message: "manual redeploy",
                active: false,
                percentage: null,
                source: "SUPERSEDED",
              },
            ],
          },
        ],
      },
      {
        name: "work",
        provider: "digitalocean-app-platform",
        app: WORK_UUID,
        context: "work",
        environments: [
          {
            versions: [{ id: "work-new", active: true, percentage: 100 }, { id: "work-old" }],
          },
        ],
      },
    ]);

    expect(calls).toEqual([
      ["doctl", "apps", "list", "--output", "json", "--context", "personal"],
      ["doctl", "apps", "list-deployments", APP_UUID, "--output", "json", "--context", "personal"],
      ["doctl", "apps", "list-deployments", WORK_UUID, "--output", "json", "--context", "work"],
    ]);
    expect(calls.some((args) => args.includes("switch") || args.includes("create"))).toBe(false);
    expect(calls.some((args) => args.includes("create-deployment"))).toBe(false);

    const textCtx = makeContext(cwd, { exec });
    expect(await runCli(["deploy:list", "personal", "--context", "override"], textCtx)).toBe(0);
    expect(textCtx.out()).toContain(
      "personal (digitalocean-app-platform: demo-web, context: override)",
    );
    expect(textCtx.out()).toContain("pers-new [active 100%] tag:main");
  });

  it("handles null deployments, missing apps, duplicate app names and missing doctl", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          web: {
            provider: "digitalocean-app-platform",
            app: "demo-web",
            context: "team",
            environments: [],
          },
        },
      },
    });

    type ListJson = {
      targets: { environments: { error: string | null; versions: unknown[] }[] }[];
    };
    const nullDeploys = makeContext(cwd, {
      exec: (_file, args) =>
        args[1] === "list"
          ? {
              code: 0,
              stdout: JSON.stringify([{ id: APP_UUID, spec: { name: "demo-web" } }]),
              stderr: "",
            }
          : { code: 0, stdout: "null\n", stderr: "" },
    });
    expect(await runCli(["deploy:list", "--json"], nullDeploys)).toBe(0);
    expect(
      (JSON.parse(nullDeploys.out()) as ListJson).targets[0]?.environments[0]?.versions,
    ).toEqual([]);

    const missingApp = makeContext(cwd, {
      exec: () => ({ code: 0, stdout: "[]", stderr: "" }),
    });
    expect(await runCli(["deploy:list", "--json"], missingApp)).toBe(1);
    expect((JSON.parse(missingApp.out()) as ListJson).targets[0]?.environments[0]?.error).toMatch(
      /not found in context "team"/,
    );

    const dupApp = makeContext(cwd, {
      exec: () => ({
        code: 0,
        stdout: JSON.stringify([
          { id: APP_UUID, spec: { name: "demo-web" } },
          { id: WORK_UUID, spec: { name: "demo-web" } },
        ]),
        stderr: "",
      }),
    });
    expect(await runCli(["deploy:list", "--json"], dupApp)).toBe(1);
    expect((JSON.parse(dupApp.out()) as ListJson).targets[0]?.environments[0]?.error).toMatch(
      /More than one DigitalOcean app/,
    );

    const noDoctl = makeContext(cwd, {
      exec: () => ({ code: null, stdout: "", stderr: "" }),
    });
    expect(await runCli(["deploy:list", "--json"], noDoctl)).toBe(1);
    expect((JSON.parse(noDoctl.out()) as ListJson).targets[0]?.environments[0]?.error).toMatch(
      /doctl is not installed/,
    );
  });
});

describe("vk deploy:logs for DigitalOcean App Platform", () => {
  it("reads logs with --tail and --context, parses timestamps and JSON lines, and redacts secrets", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          web: {
            provider: "digitalocean-app-platform",
            app: "demo-web",
            context: "personal",
            environments: [],
          },
        },
      },
    });
    const calls: string[][] = [];
    const exec: Exec = (file, args): ExecResult => {
      calls.push([file, ...args]);
      if (args[0] === "apps" && args[1] === "list") {
        return {
          code: 0,
          stdout: JSON.stringify([{ id: APP_UUID, spec: { name: "demo-web" } }]),
          stderr: "",
        };
      }
      if (args[0] === "apps" && args[1] === "logs") {
        return {
          code: 0,
          stdout: [
            'web 2026-01-02T10:00:00.123456789Z {"level":"info","message":"Server started"}',
            "api 2026-01-02T10:00:01Z password=hunter2 failed",
            "plain status line",
          ].join("\n"),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: "unexpected command" };
    };

    const jsonCtx = makeContext(cwd, { exec });
    expect(
      await runCli(["deploy:logs", "web", "--context", "work", "--limit", "2", "--json"], jsonCtx),
    ).toBe(0);
    expect(JSON.parse(jsonCtx.out())).toMatchObject({
      ok: true,
      name: "web",
      provider: "digitalocean-app-platform",
      app: "demo-web",
      context: "work",
      environment: null,
      logs: [
        {
          timestamp: "2026-01-02T10:00:01Z",
          level: null,
          message: "[api] password=[hidden] failed",
          outcome: null,
        },
        {
          timestamp: null,
          level: null,
          message: "plain status line",
          outcome: null,
        },
      ],
    });
    expect(calls).toEqual([
      ["doctl", "apps", "list", "--output", "json", "--context", "work"],
      ["doctl", "apps", "logs", APP_UUID, "--tail", "2", "--context", "work"],
    ]);
    expect(calls.some((args) => args.includes("switch"))).toBe(false);

    const textCtx = makeContext(cwd, { exec });
    expect(await runCli(["deploy:logs", "--limit", "10"], textCtx)).toBe(0);
    expect(textCtx.out()).toContain("2026-01-02T10:00:00.123456789Z [info] [web] Server started");
    expect(textCtx.out()).toContain("password=[hidden]");
  });

  it("reports empty logs and rejects --context on cloudflare-workers targets", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            environments: [],
          },
          web: {
            provider: "digitalocean-app-platform",
            app: WORK_UUID,
            environments: [],
          },
        },
      },
    });
    const badCtx = makeContext(cwd);
    expect(await runCli(["deploy:logs", "api", "--context", "work", "--json"], badCtx)).toBe(1);
    expect(badCtx.err()).toMatch(/does not support --context/);

    const emptyCtx = makeContext(cwd, {
      exec: () => ({ code: 0, stdout: "", stderr: "" }),
    });
    expect(await runCli(["deploy:logs", "web", "--json"], emptyCtx)).toBe(0);
    expect(JSON.parse(emptyCtx.out())).toMatchObject({ ok: true, logs: [] });
  });
});
