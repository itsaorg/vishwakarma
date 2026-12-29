// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findLocalInstall } from "../../src/handoff/find-local.js";
import { runLocal } from "../../src/handoff/run-local.js";
import { tempTree } from "../helpers.js";

const PKG = "node_modules/@itsaorg/vishwakarma";
const install = (bin: unknown = { vk: "main.mjs" }, main = "") => ({
  [`${PKG}/package.json`]: { version: "1.2.3", bin },
  [`${PKG}/main.mjs`]: main,
});

describe("findLocalInstall", () => {
  const own = tempTree();

  it("finds the pinned copy from a subfolder of the repo", () => {
    const root = tempTree({ ".git/HEAD": "", "a/b/x": "", ...install() });
    expect(findLocalInstall(path.join(root, "a", "b"), own)).toEqual({
      root: path.join(root, ...PKG.split("/")),
      main: path.join(root, ...PKG.split("/"), "main.mjs"),
      version: "1.2.3",
    });
  });

  it("does not look above the repo", () => {
    const root = tempTree({ "repo/.git/HEAD": "", ...install() });
    expect(findLocalInstall(path.join(root, "repo"), own)).toBeNull();
  });

  it("only looks in the current folder outside a repo", () => {
    const root = tempTree({ "sub/x": "", ...install() });
    expect(findLocalInstall(path.join(root, "sub"), own)).toBeNull();
    expect(findLocalInstall(root, own)?.version).toBe("1.2.3");
  });

  it("does not hand off to itself", () => {
    const root = tempTree({ ".git/HEAD": "", ...install() });
    expect(findLocalInstall(root, path.join(root, ...PKG.split("/")))).toBeNull();
  });

  it("ignores a broken install", () => {
    const find = (bin: unknown) =>
      findLocalInstall(tempTree({ ".git/HEAD": "", ...install(bin) }), own);
    expect(find(undefined)).not.toBeNull();
    expect(find("main.mjs")).toBeNull();
    expect(find({ vk: "missing.mjs" })).toBeNull();
    expect(find({ vk: "../../../outside.mjs" })).toBeNull();
  });
});

describe("runLocal", () => {
  it("passes the arguments and the exit code through, and marks the hand-off", () => {
    const script = `import { writeFileSync } from "node:fs";
      writeFileSync(process.argv[2], JSON.stringify([process.argv.slice(3), process.env.VK_HANDOFF]));
      process.exit(2);`;
    const root = tempTree(install({ vk: "main.mjs" }, script));
    mkdirSync(path.join(root, "out"));
    const local = findLocalInstall(root, tempTree());
    if (!local) throw new Error("no install");
    const out = path.join(root, "out", "args.json");
    expect(runLocal(local, [out, "a b", "--json"], process.env)).toBe(2);
    expect(JSON.parse(readFileSync(out, "utf8"))).toEqual([["a b", "--json"], "1"]);
  });
});
