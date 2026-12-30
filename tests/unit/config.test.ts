// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, parseConfig } from "../../src/config/load.js";
import { buildJsonSchema } from "../../src/config/schema.js";
import { starterConfig } from "../../src/config/starter.js";
import { tempTree } from "../helpers.js";

const FILE = ".vishwakarma/vk.json";

describe("loadConfig", () => {
  it("returns nothing when the repo has no config", () => {
    expect(loadConfig(tempTree()).config).toBeNull();
    expect(loadConfig(tempTree({ "package.json": { name: "x" } })).source).toBeNull();
  });

  it("reads vk.json, with a byte order mark, and fills in defaults", () => {
    const root = tempTree({ [FILE]: `\uFEFF{ "name": "demo" }` });
    const loaded = loadConfig(root);
    expect(loaded.source).toBe("vk.json");
    expect(loaded.file).toBe(path.join(root, ".vishwakarma", "vk.json"));
    expect(loaded.config?.gitFlow).toEqual({
      branches: { main: "main", develop: "develop" },
      prefixes: {
        feature: "feature/",
        bugfix: "bugfix/",
        hotfix: "hotfix/",
        release: "release/",
        support: "support/",
      },
      tagPrefix: "v",
    });
    expect(loaded.config?.github.mode).toBe("auto");
  });

  it("falls back to the vishwakarma key in package.json", () => {
    const loaded = loadConfig(tempTree({ "package.json": { vishwakarma: { name: "demo" } } }));
    expect(loaded.source).toBe("package.json");
    expect(loaded.config?.name).toBe("demo");
  });

  it("prefers vk.json and warns only when the two disagree", () => {
    const tree = (fallback: unknown): string =>
      tempTree({
        [FILE]: { $schema: "x", name: "demo" },
        "package.json": { vishwakarma: fallback },
      });
    expect(loadConfig(tree({ name: "demo", tools: [] })).warnings).toEqual([]);
    const other = loadConfig(tree({ name: "other" }));
    expect(other.config?.name).toBe("demo");
    expect(other.warnings[0]).toMatch(/disagree/);
    expect(loadConfig(tree({ nope: true })).warnings).toHaveLength(1);
  });

  it("reads the names of vk 0.2 with a warning, and ignores them next to a new config", () => {
    const old = { ".devenv/devenv.json": { name: "old" } };
    const fromFile = loadConfig(tempTree(old));
    expect(fromFile).toMatchObject({ source: "devenv.json", config: { name: "old" } });
    expect(fromFile.warnings[0]).toMatch(/vk config migrate/);
    const fromKey = loadConfig(tempTree({ "package.json": { devenv: { name: "key" } } }));
    expect(fromKey).toMatchObject({ source: "package.json", config: { name: "key" } });
    expect(fromKey.warnings[0]).toMatch(/"devenv" key.*vk config migrate/);
    const both = loadConfig(tempTree({ ...old, [FILE]: { name: "new" } }));
    expect(both).toMatchObject({ source: "vk.json", config: { name: "new" }, warnings: [] });
  });

  it("names the file when it is not JSON or cannot be read", () => {
    expect(() => loadConfig(tempTree({ [FILE]: "{" }))).toThrow(/vk\.json is not valid JSON/);
    const root = tempTree();
    mkdirSync(path.join(root, "package.json"));
    expect(() => loadConfig(root)).toThrow(/Could not read/);
  });
});

describe("parseConfig", () => {
  it("names the file, the field and the reason", () => {
    const parse = (raw: unknown) => () => parseConfig(raw, "my.json");
    expect(parse({ name: "x", runtimes: { node: 26 } })).toThrow(
      /my\.json is not valid:\n {2}runtimes\.node: /,
    );
    expect(parse({ name: "x", tasks: { check: [" "] } })).toThrow(
      /tasks\.check\.0: A command cannot be empty/,
    );
    expect(parse({ name: "x", taks: {} })).toThrow(/\(top level\): .*taks/);
    expect(parse({ name: "x", tools: ["Bad Id"] })).toThrow(/tools\.0: Use lowercase/);
    expect(parse(null)).toThrow(/top level/);
  });
});

describe("starterConfig", () => {
  it("uses the package name, .nvmrc and the scripts that exist", () => {
    const root = tempTree({
      ".nvmrc": "v26\n",
      "package.json": { name: "@o/demo", scripts: { check: "x", other: "y" } },
    });
    const draft = starterConfig(root);
    expect(draft).toMatchObject({
      name: "demo",
      runtimes: { node: "26" },
      tasks: { check: ["npm run check"] },
    });
    expect(() => parseConfig(draft, "draft")).not.toThrow();
  });

  it("uses the folder name in a repo without package.json", () => {
    const root = tempTree({ ".nvmrc": "lts/*" });
    expect(starterConfig(root)).toEqual({
      $schema: expect.any(String) as string,
      name: path.basename(root),
    });
  });
});

describe("published JSON Schema", () => {
  it("matches the zod schema (run npm run schema:build after a change)", () => {
    const file = new URL("../../schema/vk.schema.json", import.meta.url);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(
      JSON.parse(JSON.stringify(buildJsonSchema())),
    );
  });

  it("only requires the name", () => {
    expect(buildJsonSchema().required).toEqual(["name"]);
  });
});
