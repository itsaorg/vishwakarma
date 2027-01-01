// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { exec } from "../../src/util/exec.js";

describe("exec", () => {
  it("answers with empty text when the program is missing", () => {
    expect(exec("no-such-program-of-vk", [], ".")).toEqual({ code: null, stdout: "", stderr: "" });
  });
});
