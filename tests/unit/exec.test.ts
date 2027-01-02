// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { exec } from "../../src/util/exec.js";

describe("exec", () => {
  it("answers with empty text when the program is missing", () => {
    expect(exec("no-such-program-of-vk", [], ".")).toEqual({ code: null, stdout: "", stderr: "" });
  });

  it("passes an optional env object only to the started program", () => {
    const code = "process.stdout.write(process.env.VK_TEST_ENV ?? '')";
    const result = exec(process.execPath, ["-e", code], ".", undefined, undefined, {
      ...process.env,
      VK_TEST_ENV: "only-child",
    });
    expect(result).toEqual({ code: 0, stdout: "only-child", stderr: "" });
    expect(process.env.VK_TEST_ENV).toBeUndefined();
  });
});
