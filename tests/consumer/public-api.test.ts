// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as api from "../../src/index.js";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  name: string;
  bin: Record<string, string>;
  exports: Record<string, unknown>;
};

describe("public API", () => {
  it("exports the documented names from a single root entry", () => {
    expect(Object.keys(api).sort()).toEqual([
      "CliError",
      "ExitCode",
      "SCHEMA_URL",
      "buildJsonSchema",
      "canRunOnCpu",
      "detectMode",
      "devenvConfigSchema",
      "loadConfig",
      "modelTier",
      "parseConfig",
      "parseGithubRemote",
      "profileHardware",
    ]);
    expect(Object.keys(pkg.exports)).toEqual(["."]);
  });

  it("installs vishwakarma and vk, and leaves devenv to vk alias", () => {
    expect(Object.keys(pkg.bin).sort()).toEqual(["vishwakarma", "vk"]);
  });

  it("rejects a deep import", () => {
    const code = `await import(${JSON.stringify(`${pkg.name}/dist/cli/main.js`)})`;
    expect(() =>
      execFileSync(process.execPath, ["--input-type=module", "-e", code], { stdio: "pipe" }),
    ).toThrow();
  });
});
