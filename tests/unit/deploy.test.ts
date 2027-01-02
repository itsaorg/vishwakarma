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
  cloudflareWorkers,
  parseWranglerToml,
  slugifyTargetName,
  stripJsonc,
} from "../../src/deploy/cloudflare-workers.js";
import { DEPLOY_PROVIDERS, getDeployProvider } from "../../src/deploy/providers.js";
import type { CliContext, Exec, ExecResult } from "../../src/types/index.js";

const createdDirs: string[] = [];

function makeTempDir(files: Record<string, unknown> = {}): string {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-deploy-")));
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

describe("deployments schema", () => {
  it("accepts valid targets and fills default environments", () => {
    const parsed = parseConfig(
      {
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            config: "wrangler.jsonc",
            environments: ["staging", "production"],
          },
          edge: {
            provider: "cloudflare-workers",
            app: "demo-edge",
          },
        },
      },
      "vk.json",
    );
    expect(parsed.deployments).toEqual({
      api: {
        provider: "cloudflare-workers",
        app: "demo-api",
        config: "wrangler.jsonc",
        environments: ["staging", "production"],
      },
      edge: {
        provider: "cloudflare-workers",
        app: "demo-edge",
        environments: [],
      },
    });
  });

  it("rejects unknown providers, empty apps and invalid names", () => {
    const parse = (raw: unknown) => () => parseConfig(raw, "vk.json");
    expect(
      parse({ name: "demo", deployments: { api: { provider: "unknown", app: "demo-api" } } }),
    ).toThrow(/deployments\.api\.provider/);
    expect(
      parse({
        name: "demo",
        deployments: { api: { provider: "cloudflare-workers", app: "   " } },
      }),
    ).toThrow(/deployments\.api\.app/);
    expect(
      parse({
        name: "demo",
        deployments: { "Bad Name": { provider: "cloudflare-workers", app: "demo-api" } },
      }),
    ).toThrow(/deployments/);
    expect(
      parse({
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            environments: ["-bad"],
          },
        },
      }),
    ).toThrow(/deployments\.api\.environments\.0/);
  });
});

describe("deploy providers registry", () => {
  it("lists cloudflare-workers behind the DeployProvider interface", () => {
    expect(DEPLOY_PROVIDERS.map(({ id }) => id)).toEqual(["cloudflare-workers"]);
    expect(getDeployProvider("cloudflare-workers")).toBe(cloudflareWorkers);
    expect(() => getDeployProvider("nope")).toThrow(/Unknown deployment provider "nope"/);
  });
});

describe("cloudflare-workers config detection and parsing", () => {
  it("strips JSONC comments and trailing commas without corrupting URLs", () => {
    const raw = `\uFEFF{
      // worker name
      "name": "my-api",
      "route": "https://api.example.com/*?a=1//2",
      /* environments */
      "env": {
        "staging": {},
        "production": {},
      },
    }`;
    const parsed = JSON.parse(stripJsonc(raw)) as {
      name: string;
      route: string;
      env: Record<string, unknown>;
    };
    expect(parsed.name).toBe("my-api");
    expect(parsed.route).toBe("https://api.example.com/*?a=1//2");
    expect(Object.keys(parsed.env)).toEqual(["staging", "production"]);
  });

  it("parses wrangler.toml top-level name and environment sections", () => {
    const toml = `
      # Top-level config
      name = "demo_worker" # inline comment
      main = "src/index.ts"

      [vars]
      name = "ignored-in-section"

      [env.staging]
      name = "demo-worker-staging"

      [env.staging.vars]
      FOO = "bar"

      [[env.production.routes]]
      pattern = "example.com/*"
    `;
    expect(parseWranglerToml(toml)).toEqual({
      name: "demo_worker",
      environments: ["staging", "production"],
    });
    expect(slugifyTargetName("Demo_Worker!")).toBe("demo-worker");
  });

  it("prefers wrangler.jsonc over wrangler.json and wrangler.toml", () => {
    const root = makeTempDir({
      "wrangler.jsonc": '// comment\n{ "name": "from-jsonc", "env": { "staging": {}, }, }',
      "wrangler.json": { name: "from-json" },
      "wrangler.toml": 'name = "from-toml"\n',
    });
    expect(cloudflareWorkers.detect(root)).toEqual({
      name: "from-jsonc",
      target: {
        provider: "cloudflare-workers",
        app: "from-jsonc",
        config: "wrangler.jsonc",
        environments: ["staging"],
      },
    });
  });

  it("supports an explicit config path inside the repo and rejects paths outside", () => {
    const root = makeTempDir({
      "apps/api/wrangler.toml": 'name = "edge-api"\n[env.prod]\n',
    });
    expect(cloudflareWorkers.detect(root, "apps/api/wrangler.toml")).toEqual({
      name: "edge-api",
      target: {
        provider: "cloudflare-workers",
        app: "edge-api",
        config: "apps/api/wrangler.toml",
        environments: ["prod"],
      },
    });
    expect(() => cloudflareWorkers.detect(root, "../outside.toml")).toThrow(/inside the repo/);
    expect(() => cloudflareWorkers.detect(root, "missing.toml")).toThrow(/not found/);
    expect(cloudflareWorkers.detect(makeTempDir())).toBeNull();
  });

  it("parses versions, active deployments and tail logs with redaction", () => {
    const versions = cloudflareWorkers.parseVersions(
      `Notice: update available\n${JSON.stringify([
        {
          id: "ver-1",
          number: 1,
          metadata: {
            created_on: "2026-01-01T00:00:00.000Z",
            author_email: "a@example.com",
            source: "wrangler",
          },
          annotations: { "workers/message": "first" },
        },
        {
          id: "ver-2",
          number: 2,
          metadata: {
            created_on: "2026-01-02T00:00:00.000Z",
            author_email: "b@example.com",
            source: "wrangler",
          },
          annotations: { "workers/message": "second", "workers/tag": "v2" },
        },
      ])}`,
    );
    expect(versions.map(({ id }) => id)).toEqual(["ver-2", "ver-1"]);
    expect(versions[0]).toMatchObject({
      number: 2,
      author: "b@example.com",
      message: "second",
      tag: "v2",
      source: "wrangler",
    });

    const active = cloudflareWorkers.parseDeployments?.(
      JSON.stringify([
        {
          created_on: "2026-01-01T00:00:00.000Z",
          versions: [{ version_id: "ver-1", percentage: 100 }],
        },
        {
          created_on: "2026-01-02T00:00:00.000Z",
          versions: [
            { version_id: "ver-2", percentage: 90 },
            { version_id: "ver-1", percentage: 10 },
          ],
        },
      ]),
    );
    expect(active?.get("ver-2")).toBe(90);
    expect(active?.get("ver-1")).toBe(10);

    const ndjson = [
      "Successfully created tail, expires at 2027-01-02T00:00:00Z",
      JSON.stringify({
        outcome: "ok",
        eventTimestamp: 1700000000000,
        logs: [
          {
            level: "log",
            message: ["token=supersecret123", "ok"],
            timestamp: 1700000000100,
          },
        ],
        exceptions: [{ name: "TypeError", message: "bad input", timestamp: 1700000000200 }],
      }),
      JSON.stringify({
        outcome: "ok",
        eventTimestamp: 1700000001000,
        event: { request: { method: "GET", url: "https://api.example.com/health" } },
      }),
      "plain fallback line",
    ].join("\n");

    const logs = cloudflareWorkers.parseLogs(ndjson);
    expect(logs).toHaveLength(4);
    expect(logs[0]).toMatchObject({
      level: "log",
      message: "token=[hidden] ok",
      outcome: "ok",
    });
    expect(logs[1]).toMatchObject({
      level: "error",
      message: "TypeError: bad input",
    });
    expect(logs[2]).toMatchObject({
      level: "info",
      message: "GET https://api.example.com/health",
    });
    expect(logs[3]).toMatchObject({
      timestamp: null,
      level: null,
      message: "plain fallback line",
    });
    expect(cloudflareWorkers.parseLogs(ndjson, 2)).toHaveLength(2);
  });
});

describe("vk deploy:init", () => {
  it("writes a target from Wrangler config, supports --dry-run and is idempotent", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": { name: "demo", tools: ["wrangler"] },
      "wrangler.toml": 'name = "Demo_API"\n[env.staging]\n[env.production]\n',
    });
    const configPath = path.join(cwd, ".vishwakarma", "vk.json");
    const calls: string[] = [];
    const exec: Exec = (file, args) => {
      calls.push([file, ...args].join(" "));
      return { code: 0, stdout: "", stderr: "" };
    };

    const dry = makeContext(cwd, { exec });
    expect(await runCli(["deploy:init", "--dry-run", "--json"], dry)).toBe(0);
    expect(JSON.parse(dry.out())).toMatchObject({
      ok: true,
      dryRun: true,
      created: true,
      name: "demo-api",
      target: {
        provider: "cloudflare-workers",
        app: "Demo_API",
        config: "wrangler.toml",
        environments: ["staging", "production"],
      },
    });
    expect(JSON.parse(readFileSync(configPath, "utf8"))).toEqual({
      name: "demo",
      tools: ["wrangler"],
    });

    const write = makeContext(cwd, { exec });
    expect(await runCli(["deploy:init", "--yes", "--json"], write)).toBe(0);
    expect(JSON.parse(write.out())).toMatchObject({ ok: true, created: true, updated: false });
    expect(JSON.parse(readFileSync(configPath, "utf8"))).toEqual({
      name: "demo",
      tools: ["wrangler"],
      deployments: {
        "demo-api": {
          provider: "cloudflare-workers",
          app: "Demo_API",
          config: "wrangler.toml",
          environments: ["staging", "production"],
        },
      },
    });

    const again = makeContext(cwd, { exec });
    expect(await runCli(["deploy:init", "--yes", "--json"], again)).toBe(0);
    expect(JSON.parse(again.out())).toMatchObject({ ok: true, created: false, updated: false });
    expect(calls).toEqual([]);
  });

  it("supports --name, --config and fails cleanly without vk.json or wrangler config", async () => {
    const noVk = makeTempDir({ ".git/HEAD": "", "wrangler.toml": 'name = "api"\n' });
    const c1 = makeContext(noVk);
    expect(await runCli(["deploy:init", "--yes", "--json"], c1)).toBe(1);
    expect(c1.err()).toMatch(/vk config init/);

    const noWrangler = makeTempDir({ ".git/HEAD": "", ".vishwakarma/vk.json": { name: "demo" } });
    const c2 = makeContext(noWrangler);
    expect(await runCli(["deploy:init", "--yes", "--json"], c2)).toBe(1);
    expect(c2.err()).toMatch(/No deployment config found/);

    const custom = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": { name: "demo" },
      "services/edge/wrangler.jsonc": '{ "name": "edge-worker" }',
    });
    const c3 = makeContext(custom);
    expect(
      await runCli(
        ["deploy:init", "--name", "edge", "--config", "services/edge/wrangler.jsonc", "--yes"],
        c3,
      ),
    ).toBe(0);
    expect(JSON.parse(readFileSync(path.join(custom, ".vishwakarma/vk.json"), "utf8"))).toEqual({
      name: "demo",
      deployments: {
        edge: {
          provider: "cloudflare-workers",
          app: "edge-worker",
          config: "services/edge/wrangler.jsonc",
          environments: [],
        },
      },
    });
  });
});

describe("vk deploy:list", () => {
  it("lists apps, versions and active traffic percentages without deploying", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            config: "wrangler.toml",
            environments: ["staging", "production"],
          },
        },
      },
    });
    const calls: string[][] = [];
    const exec: Exec = (file, args): ExecResult => {
      calls.push([file, ...args]);
      const joined = args.join(" ");
      if (args[0] === "versions" && args[1] === "list") {
        const isProd = joined.includes("--env production");
        return {
          code: 0,
          stdout: JSON.stringify([
            {
              id: isProd ? "prod-v2" : "stg-v5",
              number: isProd ? 2 : 5,
              metadata: {
                created_on: "2026-01-02T00:00:00.000Z",
                author_email: "dev@example.com",
              },
              annotations: { "workers/message": isProd ? "prod release" : "stg build" },
            },
          ]),
          stderr: "",
        };
      }
      if (args[0] === "deployments" && args[1] === "list") {
        const isProd = joined.includes("--env production");
        return {
          code: 0,
          stdout: JSON.stringify([
            {
              created_on: "2026-01-02T00:00:00.000Z",
              versions: [{ version_id: isProd ? "prod-v2" : "stg-v5", percentage: 100 }],
            },
          ]),
          stderr: "",
        };
      }
      return { code: 1, stdout: "", stderr: "unexpected command" };
    };

    const jsonCtx = makeContext(cwd, { exec });
    expect(await runCli(["deploy:list", "--json"], jsonCtx)).toBe(0);
    expect(JSON.parse(jsonCtx.out())).toMatchObject({
      ok: true,
      targets: [
        {
          name: "api",
          provider: "cloudflare-workers",
          app: "demo-api",
          config: "wrangler.toml",
          environments: [
            {
              environment: "staging",
              versions: [{ id: "stg-v5", number: 5, active: true, percentage: 100 }],
              error: null,
            },
            {
              environment: "production",
              versions: [{ id: "prod-v2", number: 2, active: true, percentage: 100 }],
              error: null,
            },
          ],
        },
      ],
    });
    expect(calls.some((args) => args.includes("deploy"))).toBe(false);

    const textCtx = makeContext(cwd, { exec });
    expect(await runCli(["deploy:list", "api", "--env", "production"], textCtx)).toBe(0);
    expect(textCtx.out()).toContain("api (cloudflare-workers: demo-api)");
    expect(textCtx.out()).toContain("prod-v2 [active 100%]");
  });

  it("reports empty config, partial failures and missing wrangler", async () => {
    const empty = makeTempDir({ ".git/HEAD": "", ".vishwakarma/vk.json": { name: "demo" } });
    const c1 = makeContext(empty);
    expect(await runCli(["deploy:list", "--json"], c1)).toBe(0);
    expect(JSON.parse(c1.out())).toMatchObject({ ok: true, targets: [] });

    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            environments: ["staging", "production"],
          },
        },
      },
    });
    const exec: Exec = (_file, args) =>
      args.includes("staging")
        ? {
            code: 0,
            stdout: JSON.stringify([{ id: "stg-1", number: 1 }]),
            stderr: "",
          }
        : { code: null, stdout: "", stderr: "" };
    const c2 = makeContext(cwd, { exec });
    expect(await runCli(["deploy:list", "--json"], c2)).toBe(1);
    const data = JSON.parse(c2.out()) as {
      ok: boolean;
      warnings: string[];
      targets: {
        environments: { environment: string; error: string | null; versions: unknown[] }[];
      }[];
    };
    expect(data.ok).toBe(false);
    expect(data.targets[0]?.environments[0]?.versions).toHaveLength(1);
    expect(data.targets[0]?.environments[1]?.error).toMatch(/wrangler is not installed/);
    expect(data.warnings).toHaveLength(1);
  });
});

describe("vk deploy:logs", () => {
  it("reads logs with --json and text, auto-selecting single target and handling timeout output", async () => {
    const cwd = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            config: "wrangler.jsonc",
            environments: ["production"],
          },
        },
      },
    });
    const seen: { args: string[]; timeout?: number | undefined }[] = [];
    const exec: Exec = (file, args, _cwd, _input, timeoutMs) => {
      seen.push({ args: [file, ...args], timeout: timeoutMs });
      return {
        code: null,
        stdout: `${JSON.stringify({
          outcome: "ok",
          eventTimestamp: 1700000000000,
          logs: [{ level: "log", message: ["hello from worker"], timestamp: 1700000000100 }],
        })}\n`,
        stderr: "Connected to demo-api",
      };
    };

    const jsonCtx = makeContext(cwd, { exec });
    expect(
      await runCli(["deploy:logs", "--limit", "10", "--seconds", "3", "--json"], jsonCtx),
    ).toBe(0);
    expect(JSON.parse(jsonCtx.out())).toMatchObject({
      ok: true,
      name: "api",
      provider: "cloudflare-workers",
      app: "demo-api",
      environment: "production",
      logs: [{ level: "log", message: "hello from worker", outcome: "ok" }],
    });
    expect(seen[0]).toEqual({
      args: [
        "wrangler",
        "tail",
        "--format",
        "json",
        "--config",
        "wrangler.jsonc",
        "--env",
        "production",
      ],
      timeout: 3000,
    });
    expect(seen.some(({ args }) => args.includes("deploy"))).toBe(false);

    const textCtx = makeContext(cwd, { exec });
    expect(await runCli(["deploy:logs"], textCtx)).toBe(0);
    expect(textCtx.out()).toContain("[log] hello from worker");
  });

  it("requires target or --env when ambiguous, and reports missing wrangler", async () => {
    const multi = makeTempDir({
      ".git/HEAD": "",
      ".vishwakarma/vk.json": {
        name: "demo",
        deployments: {
          api: {
            provider: "cloudflare-workers",
            app: "demo-api",
            environments: ["staging", "production"],
          },
          web: {
            provider: "cloudflare-workers",
            app: "demo-web",
            environments: [],
          },
        },
      },
    });

    const c1 = makeContext(multi);
    expect(await runCli(["deploy:logs", "--json"], c1)).toBe(1);
    expect(c1.err()).toMatch(/More than one deployment target/);

    const c2 = makeContext(multi);
    expect(await runCli(["deploy:logs", "api", "--json"], c2)).toBe(1);
    expect(c2.err()).toMatch(/multiple environments/);

    const c3 = makeContext(multi, {
      exec: () => ({ code: null, stdout: "", stderr: "" }),
    });
    expect(await runCli(["deploy:logs", "web", "--json"], c3)).toBe(1);
    expect(c3.err()).toMatch(/wrangler is not installed/);
  });
});
