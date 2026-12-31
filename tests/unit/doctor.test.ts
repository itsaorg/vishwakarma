// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { parseConfig } from "../../src/config/load.js";
import {
  checkDisks,
  checkGit,
  checkGithubAuth,
  checkPath,
  checkRuntimes,
  checkTools,
  matchesVersion,
} from "../../src/doctor/checks.js";
import { profileHardware } from "../../src/hardware/profile.js";
import type { DoctorCheck, Exec } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const states = (checks: DoctorCheck[]) =>
  Object.fromEntries(checks.map(({ id, state }) => [id, state]));
const exec =
  (table: Record<string, string>): Exec =>
  (file, args) => {
    const key = [file, ...args].join(" ");
    return { code: key in table ? 0 : 1, stdout: table[key] ?? "", stderr: "" };
  };

describe("runtime checks", () => {
  it("compares only the parts that were asked for", () => {
    expect(matchesVersion("3.13.2", "3.13")).toBe(true);
    expect(matchesVersion("3.1.3", "3.13")).toBe(false);
    expect(matchesVersion("26.1.0", "2")).toBe(false);
  });

  it("checks Node.js and each runtime in the config", () => {
    const config = parseConfig(
      { name: "x", runtimes: { node: "26", python: "3.13", rust: "1.90", "c-cpp": "15" } },
      "x",
    );
    const context = fakeContext({
      exec: exec({ "python3 --version": "Python 3.12.1", "gcc --version": "gcc (GCC) 15.2.0" }),
    });
    const checks = checkRuntimes(context, config, "26.3.0");
    expect(states(checks)).toEqual({
      "runtime:node": "ok",
      "runtime:python": "fail",
      "runtime:rust": "fail",
      "runtime:c-cpp": "ok",
    });
    expect(checks[1]?.detail).toMatch(/3\.12\.1 is installed, but this repo needs 3\.13/);
    expect(checkRuntimes(context, null, "24.0.0")[0]?.state).toBe("fail");
  });
});

describe("other checks", () => {
  it("fails without Git and warns about the rest", () => {
    expect(states(checkTools(fakeContext()))).toEqual({
      "tool:git": "fail",
      "tool:git-flow": "warn",
      "tool:gh": "warn",
      "tool:package-manager": "warn",
    });
  });

  it("asks for the PATH entry only once the folder exists", () => {
    expect(states(checkPath(fakeContext()))["path:vk-bin"]).toBe("ok");
    const home = tempTree({ ".vishwakarma/bin/tool": "" });
    const check = checkPath(fakeContext({ home }))[0];
    expect(check?.state).toBe("warn");
    expect(check?.fix).toContain('export PATH="$HOME/.vishwakarma/bin:$PATH"');
    const PATH = path.join(home, ".vishwakarma", "bin");
    expect(states(checkPath(fakeContext({ home, env: { PATH } })))["path:vk-bin"]).toBe("ok");
  });

  it("checks Git identity, signing and hooks", () => {
    const root = tempTree({ ".git/hooks/pre-commit": "" });
    const good = exec({
      "git config --get user.name": "n",
      "git config --get user.email": "e",
      "git config --get commit.gpgsign": "true",
      "git rev-parse --path-format=absolute --git-path hooks": `${root}/.git/hooks\n`,
    });
    expect(new Set(Object.values(states(checkGit(fakeContext({ exec: good }), root))))).toEqual(
      new Set(["ok"]),
    );
    expect(states(checkGit(fakeContext(), root))).toEqual({
      "git:user.name": "fail",
      "git:user.email": "fail",
      "git:signing": "warn",
      "git:hooks": "warn",
    });
  });

  it("never repeats what gh prints", () => {
    const leaky: Exec = () => ({ code: 1, stdout: "Token: gho_secret", stderr: "gho_secret" });
    const checks = checkGithubAuth(fakeContext({ exec: leaky }));
    expect(checks[0]?.state).toBe("warn");
    expect(JSON.stringify(checks)).not.toContain("gho_");
    const missing: Exec = () => ({ code: null, stdout: "", stderr: "" });
    expect(checkGithubAuth(fakeContext({ exec: missing }))).toEqual([]);
  });

  it("warns about a drive with less than 5 GB", () => {
    const hardware = { ...profileHardware(fakeContext()), disks: [{ mount: "/", freeBytes: 1 }] };
    expect(checkDisks(hardware)[0]).toMatchObject({ id: "disk:/", state: "warn" });
  });
});

describe("vk doctor", () => {
  it("gives every problem a fix, and exits with 1 when a check fails", async () => {
    const context = fakeContext();
    expect(await runCli(["doctor", "--json"], context)).toBe(1);
    const result = JSON.parse(context.out()) as { ok: boolean; checks: DoctorCheck[] };
    expect(result.ok).toBe(false);
    for (const { state, fix } of result.checks) {
      expect(fix === null).toBe(state === "ok");
    }
  });

  it("prints a readable report", async () => {
    const context = fakeContext();
    await runCli(["doctor"], context);
    expect(context.out()).toMatch(/❌ tool:git: .*\n {3}Fix: /);
    expect(context.out()).toMatch(/\d+ failed, \d+ warnings\.\n$/);
  });
});

describe("vk machine profile", () => {
  it("prints the hardware of vk doctor, and exits with 0 where vk doctor finds problems", async () => {
    const context = fakeContext();
    expect(await runCli(["machine", "profile", "--json"], context)).toBe(0);
    const result = JSON.parse(context.out()) as { ok: boolean; hardware: object };
    expect(result.ok).toBe(true);
    expect(result).not.toHaveProperty("checks");
    const doctor = fakeContext({ home: context.home });
    expect(await runCli(["doctor", "--json"], doctor)).toBe(1);
    const { hardware } = JSON.parse(doctor.out()) as { hardware: object };
    expect(Object.keys(result.hardware)).toEqual(Object.keys(hardware));
  });

  it("prints a readable report", async () => {
    const context = fakeContext();
    await runCli(["machine", "profile"], context);
    expect(context.out()).toMatch(
      /^CPU .*\nRAM [\s\S]*Models .*\nDisk .* free\)[\s\S]*Store {4}ollama: /,
    );
  });
});
