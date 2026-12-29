// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { assertSpace, freeBytes, MIN_FREE_BYTES } from "../../src/provisioner/disk.js";
import { downloadVerified } from "../../src/provisioner/download.js";
import { fetchHttps } from "../../src/provisioner/fetch-https.js";
import { MANAGERS } from "../../src/provisioner/managers.js";
import { availableManagers, planPackage } from "../../src/provisioner/plan.js";
import { runVendorScript, VENDORS } from "../../src/provisioner/vendor-script.js";
import type { GlobalOptions } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const GIB = 1024 ** 3;
const PLENTY = 100 * GIB;
const options: GlobalOptions = { yes: false, json: false, dryRun: false, verbose: false };
const yes = { ...options, yes: true };

/** Serves fixed answers by address. A string is a redirect. */
const web = (pages: Record<string, string | Response>): typeof fetch =>
  vi.fn((url: string | URL | Request) => {
    const address = url instanceof Request ? url.url : String(url);
    const page = pages[address];
    if (page === undefined) return Promise.reject(new Error(`unexpected ${address}`));
    return Promise.resolve(
      typeof page === "string"
        ? new Response(null, { status: 302, headers: { location: page } })
        : page,
    );
  });

const machine = (platform: NodeJS.Platform, commands: string[], isRoot = false) => ({
  platform,
  isRoot,
  env: { PATH: tempTree(Object.fromEntries(commands.map((name) => [name, ""]))) },
});

describe("package managers", () => {
  it.each(MANAGERS.map((manager) => [manager.platform, manager.id, manager] as const))(
    "installs and updates one package without questions on %s with %s",
    (_platform, _id, manager) => {
      for (const command of [manager.install("demo"), manager.update("demo")]) {
        expect(command.filter((part) => part === "demo")).toHaveLength(1);
        expect(command.join(" ")).toMatch(/install|update|upgrade|-S/);
      }
    },
  );
});

describe("planPackage", () => {
  const names = { winget: "Git.Git", choco: "git", scoop: "git", pacman: "git" };
  const windows = ["scoop.cmd", "pacman.exe", "choco.exe", "winget.exe"];

  it("tries winget, choco, scoop, then pacman on Windows", () => {
    const ids = availableManagers(machine("win32", windows)).map((manager) => manager.id);
    expect(ids).toEqual(["winget", "choco", "scoop", "pacman"]);
    expect(planPackage(names, "install", machine("win32", windows))?.command.slice(0, 5)).toEqual([
      "winget",
      "install",
      "--id",
      "Git.Git",
      "--exact",
    ]);
  });

  it("moves on when a manager does not have the package", () => {
    const plan = planPackage({ scoop: "git" }, "update", machine("win32", windows));
    expect(plan).toMatchObject({ manager: "scoop" });
    expect(plan?.command.slice(-3)).toEqual(["scoop", "update", "git"]);
  });

  it("only takes UCRT64 packages from pacman on Windows", () => {
    const here = machine("win32", ["pacman.exe"]);
    expect(planPackage({ pacman: "git" }, "install", here)).toBeNull();
    const name = "mingw-w64-ucrt-x86_64-gcc";
    expect(planPackage({ pacman: name }, "install", here)?.name).toBe(name);
  });

  // A Windows path holds a colon, so a POSIX PATH can only be tested on a POSIX system.
  it.skipIf(process.platform === "win32").each([
    ["darwin", "brew", { brew: "git" }, ["brew", "install", "git"]],
    ["linux", "apt-get", { apt: "git" }, ["sudo", "apt-get", "install", "-y", "git"]],
    ["linux", "dnf", { dnf: "git" }, ["sudo", "dnf", "install", "-y", "git"]],
  ] as const)("builds the %s command for %s", (platform, command, packages, expected) => {
    expect(planPackage(packages, "install", machine(platform, [command]))?.command).toEqual(
      expected,
    );
    const root = planPackage(packages, "update", machine(platform, [command], true));
    expect(root?.command[0]).toBe(command);
  });

  it("returns null without a manager, and refuses an unsafe name", () => {
    expect(planPackage(names, "install", machine("win32", []))).toBeNull();
    for (const winget of ["--source=evil", "a b", "a&calc"]) {
      expect(() => planPackage({ winget }, "install", machine("win32", windows))).toThrow(
        /not a valid package name/,
      );
    }
  });
});

describe("disk space", () => {
  it("keeps 5 GB free", () => {
    expect(() => {
      assertSpace(GIB, "/x", 6 * GIB);
    }).not.toThrow();
    expect(() => {
      assertSpace(GIB + 1, "/x", 6 * GIB);
    }).toThrow(/5 GB must stay free/);
  });

  it("measures a folder that does not exist yet", () => {
    expect(freeBytes(path.join(tempTree(), "a", "b"))).toBeGreaterThan(0);
  });
});

describe("fetchHttps", () => {
  it("follows a redirect to a listed host only", async () => {
    const pages = web({
      "https://a.dev/x": "https://b.dev/y",
      "https://b.dev/y": new Response("ok"),
    });
    expect(await (await fetchHttps("https://a.dev/x", pages, ["a.dev", "b.dev"])).text()).toBe(
      "ok",
    );
    await expect(fetchHttps("https://a.dev/x", pages, ["a.dev"])).rejects.toThrow(/b\.dev/);
  });

  it("refuses http, another port, an error page and a redirect loop", async () => {
    const pages = web({
      "https://a.dev/http": "http://a.dev/x",
      "https://a.dev/port": "https://a.dev:8443/x",
      "https://a.dev/loop": "https://a.dev/loop",
      "https://a.dev/gone": new Response("no", { status: 404 }),
    });
    const get = (name: string) => fetchHttps(`https://a.dev/${name}`, pages, ["a.dev"]);
    await expect(get("http")).rejects.toThrow(/only https/);
    await expect(get("port")).rejects.toThrow(/own domains/);
    await expect(get("loop")).rejects.toThrow(/too many times/);
    await expect(get("gone")).rejects.toThrow(/404/);
  });
});

describe("downloadVerified", () => {
  const url = "https://a.dev/tool";
  const sha256 = createHash("sha256").update("tool").digest("hex");
  const serve = (headers = {}) => web({ [url]: new Response("tool", { headers }) });

  it("puts a file with the right checksum in place", async () => {
    const folder = path.join(tempTree(), "bin");
    const request = { name: "tool", url, sha256: sha256.toUpperCase() };
    const file = await downloadVerified(request, folder, serve(), PLENTY);
    expect(readFileSync(file, "utf8")).toBe("tool");
    expect(readdirSync(folder)).toEqual(["tool"]);
  });

  it("removes a file with the wrong checksum and keeps the old one", async () => {
    const folder = tempTree({ tool: "old" });
    const request = { name: "tool", url, sha256: "0".repeat(64) };
    await expect(downloadVerified(request, folder, serve(), PLENTY)).rejects.toThrow(
      /wrong checksum and was removed/,
    );
    expect(readdirSync(folder)).toEqual(["tool"]);
    expect(readFileSync(path.join(folder, "tool"), "utf8")).toBe("old");
  });

  it("refuses before the download when the announced size does not fit", async () => {
    const folder = path.join(tempTree(), "bin");
    const big = serve({ "content-length": String(2 * GIB) });
    const get = downloadVerified({ name: "tool", url, sha256 }, folder, big, 6 * GIB);
    await expect(get).rejects.toThrow(/Not enough disk space/);
    expect(existsSync(folder)).toBe(false);
  });

  it("stops when the server sends more than fits", async () => {
    const folder = tempTree();
    const get = downloadVerified(
      { name: "tool", url, sha256 },
      folder,
      serve(),
      MIN_FREE_BYTES + 2,
    );
    await expect(get).rejects.toThrow(/Not enough disk space/);
    expect(readdirSync(folder)).toEqual([]);
  });

  it("needs a checksum and a plain file name", async () => {
    const get = (name: string, sum: string) =>
      downloadVerified({ name, url, sha256: sum }, tempTree(), serve(), PLENTY);
    await expect(get("tool", "")).rejects.toThrow(/no valid SHA-256/);
    await expect(get("../tool", sha256)).rejects.toThrow(/plain file name/);
    await expect(get("..", sha256)).rejects.toThrow(/plain file name/);
  });
});

describe("runVendorScript", () => {
  const no = () => Promise.resolve(false);
  const context = (platform: NodeJS.Platform = "linux", text = "#!/bin/sh\necho hi\n") => {
    const ran: { command: string[]; content: string }[] = [];
    const url = platform === "win32" ? VENDORS.uv.ps1 : VENDORS.uv.sh;
    return {
      ran,
      ...fakeContext({
        platform,
        fetch: web({ [url ?? ""]: new Response(text) }),
        run: (command) => {
          ran.push({ command, content: readFileSync(command.at(-1) ?? "", "utf8") });
          return 0;
        },
      }),
    };
  };

  it("shows the script, then runs exactly that text with --yes", async () => {
    const here = context();
    expect(await runVendorScript("uv", here, yes, no)).toEqual({ url: VENDORS.uv.sh, ran: true });
    expect(here.err()).toContain("echo hi");
    expect(here.ran[0]?.command[0]).toBe("sh");
    expect(here.ran[0]?.content).toBe("#!/bin/sh\necho hi\n");
    expect(existsSync(here.ran[0]?.command[1] ?? "")).toBe(false);
  });

  it("uses PowerShell on Windows and bash for a bash script", async () => {
    const windows = context("win32", "Write-Host hi");
    await runVendorScript("uv", windows, yes, no);
    expect(windows.ran[0]?.command[0]).toBe("powershell.exe");
    expect(windows.ran[0]?.content).toBe("\uFEFFWrite-Host hi");
    const bash = context("linux", "#!/usr/bin/env bash\n");
    await runVendorScript("uv", bash, yes, no);
    expect(bash.ran[0]?.command[0]).toBe("bash");
  });

  it("does not run with --dry-run, without --yes, or after a no", async () => {
    const dry = context();
    expect((await runVendorScript("uv", dry, { ...yes, dryRun: true }, no)).ran).toBe(false);
    const quiet = context();
    await expect(runVendorScript("uv", quiet, options, no)).rejects.toThrow(/--yes/);
    const asked = { ...context(), interactive: true };
    expect((await runVendorScript("uv", asked, options, no)).ran).toBe(false);
    expect([...dry.ran, ...quiet.ran, ...asked.ran]).toEqual([]);
  });

  it("refuses an empty script, a failed one, and rustup's program on Windows", async () => {
    await expect(runVendorScript("uv", context("linux", " "), yes, no)).rejects.toThrow(/usable/);
    const failing = { ...context(), run: () => 3 };
    await expect(runVendorScript("uv", failing, yes, no)).rejects.toThrow(/exit code 3/);
    await expect(runVendorScript("rustup", context("win32"), yes, no)).rejects.toThrow(
      /no install script/,
    );
  });

  it("lists every script on its vendor's own hosts", () => {
    for (const { hosts, sh, ps1 } of Object.values(VENDORS)) {
      for (const url of [sh, ps1]) {
        if (url) expect(hosts).toContain(new URL(url).hostname);
      }
    }
  });
});
