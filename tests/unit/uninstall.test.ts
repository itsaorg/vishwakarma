// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { INSTALLERS } from "../../src/installers/registry.js";
import { PROTECTED } from "../../src/installers/removal.js";
import { managerCommand } from "../../src/provisioner/managers.js";
import type { InstallContext, PackageManagerId } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

// Apps on the machine that runs the tests must not count.
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return {
    ...fs,
    existsSync: (file: string) => !/^[\\/](Applications|opt)\b/.test(file) && fs.existsSync(file),
  };
});

/** For each manager: what lists VLC, its answer, and the only command that may remove it. */
const CASES: [name: string, lists: string, answer: string, command: string][] = [
  [
    "win32 winget",
    "winget list",
    "VLC media player  VideoLAN.VLC  3.0.20  winget",
    "winget uninstall --id VideoLAN.VLC --exact --source winget --accept-source-agreements --disable-interactivity",
  ],
  ["win32 choco", "choco list", "vlc|3.0.20", "choco uninstall vlc --yes --no-progress"],
  ["darwin brew", "brew list", "vlc 3.0.20", "env HOMEBREW_NO_AUTOREMOVE=1 brew uninstall vlc"],
  ["linux apt", "dpkg-query", "installed vlc 3.0.20-1", "sudo dpkg --remove vlc"],
  ["linux dnf", "rpm --query", "vlc 3.0.20-1.fc44", "sudo rpm --erase vlc"],
  ["linux pacman", "pacman -Q", "vlc 3.0.20-1", "sudo pacman -R --noconfirm vlc"],
];

/** A computer whose package manager forgets what it removed. */
function computer(
  name: string,
  answers: [lists: string, answer: string][],
  { code = 0, forgets = true, interactive = false, files = {} } = {},
) {
  const [platform, id] = name.split(" ") as [NodeJS.Platform, PackageManagerId];
  const ran: string[] = [];
  const said: string[] = [];
  const context = fakeContext({
    platform,
    interactive,
    isRoot: false,
    env: { PATH: tempTree({ [managerCommand(id)]: "", ...files }) },
    progress: (text) => said.push(text),
    exec: (file, args) => {
      const line = [path.basename(file), ...args].join(" ");
      const found = answers.find(([start]) => line.includes(start));
      const isGone = forgets && code === 0 && ran.length > 0;
      return { code: 0, stdout: isGone ? "" : (found?.[1] ?? ""), stderr: "" };
    },
    run: ([file, ...args]) => {
      ran.push([path.basename(file), ...args].join(" "));
      return code;
    },
  });
  const uninstall = async (...args: string[]) => {
    const exit = await runCli(["machine", "uninstall", ...args, "--json"], context);
    const data = JSON.parse(context.out()) as {
      results: { id: string; status: string; parts: { detail: string }[]; notes: string[] }[];
      error?: { message: string };
    };
    return { exit, ...data };
  };
  return { uninstall, context, ran, said };
}

const onWindows = process.platform === "win32";
const cases = CASES.filter(([name]) => !onWindows || name.startsWith("win32"));
const WINGET = CASES[0] ?? ["", "", "", ""];

describe("vk machine uninstall", () => {
  it.each(cases)("removes with %s", async (name, lists, answer, command) => {
    const dry = computer(name, [[lists, answer]]);
    const plan = await dry.uninstall("vlc", "--dry-run");
    expect(plan.results).toMatchObject([{ status: "planned", parts: [{ detail: command }] }]);
    expect(dry.ran).toEqual([]);
    const real = computer(name, [[lists, answer]]);
    const { results, exit } = await real.uninstall("vlc", "--yes");
    expect(results).toMatchObject([{ id: "vlc", status: "removed" }]);
    expect(real.ran).toEqual([command]);
    expect(exit).toBe(0);
  });

  it.each([...PROTECTED])("never removes %s, and then nothing else either", async (id) => {
    const at = computer(WINGET[0], [[WINGET[1], WINGET[2]]]);
    const { exit, error } = await at.uninstall("vlc", id, "--yes");
    expect(error?.message).toContain("does not remove");
    expect(exit).not.toBe(0);
    expect(at.ran).toEqual([]);
  });

  it("has no tool that shares a package with a protected one", () => {
    for (const platform of ["win32", "darwin", "linux"] as const) {
      const context = { cli: fakeContext({ platform }), runtimes: {}, modelTier: 0, arch: "x64" };
      const packagesOf = (isProtected: boolean) =>
        INSTALLERS.filter(({ id }) => PROTECTED.has(id) === isProtected)
          .flatMap((one) => one.partsOf(context as unknown as InstallContext))
          .flatMap(({ packages, npm }) => [...Object.entries(packages ?? {}), ["npm", npm]])
          .filter(([, name]) => name !== undefined)
          .map(([manager, name]) => `${manager ?? ""} ${name ?? ""}`);
      const others = new Set(packagesOf(false));
      expect(packagesOf(true).filter((name) => others.has(name))).toEqual([]);
    }
  });

  it("asks before it starts, and shows the exact commands", async () => {
    const at = computer(WINGET[0], [[WINGET[1], WINGET[2]]]);
    const { error } = await at.uninstall("vlc");
    expect(error?.message).toContain("--yes");
    expect(at.ran).toEqual([]);
  });

  it("leaves alone what no package manager reports, and says what to do", async () => {
    const at = computer(WINGET[0], [
      [WINGET[1], "Spotify  MSIX\\SpotifyAB.SpotifyMusic_1.314.0_x64__zpdnekdrzrea0  1.314.0"],
    ]);
    const { results, exit } = await at.uninstall("spotify", "vlc", "--yes");
    expect(results).toMatchObject([
      { id: "spotify", status: "manual" },
      { id: "vlc", status: "missing" },
    ]);
    expect(results[0]?.parts[0]?.detail).toContain("Installed apps");
    expect(at.ran).toEqual([]);
    expect(exit).toBe(0);
  });

  it("says when it failed, and when a copy is still there", async () => {
    const failed = await computer(WINGET[0], [[WINGET[1], WINGET[2]]], { code: 5 }).uninstall(
      "vlc",
      "--yes",
    );
    expect(failed).toMatchObject({ exit: 1, results: [{ status: "failed" }] });
    const open = await computer(WINGET[0], [[WINGET[1], WINGET[2]]], { forgets: false }).uninstall(
      "vlc",
      "--yes",
    );
    expect(open.results).toMatchObject([{ status: "manual" }]);
    expect(open.results[0]?.parts[0]?.detail).toContain("still there");
  });

  it("removes the tools of npm and uv, and names what shares an app", async () => {
    const npm = computer(
      "win32 winget",
      [["ls --depth=0", '{"dependencies":{"wrangler":{"version":"4.1.0"}}}']],
      {
        files: {
          "wrangler.cmd": "",
          "npm.cmd": "",
          "node_modules/npm/bin/npm-cli.js": "",
        },
      },
    );
    expect((await npm.uninstall("wrangler", "--dry-run")).results).toMatchObject([
      { status: "planned", parts: [{ detail: "npm uninstall --global wrangler" }] },
    ]);
    const uv = computer("win32 winget", [["tool list", "kaggle v1.7.4\n- kaggle.exe"]], {
      files: { "uv.exe": "", "kaggle.exe": "" },
    });
    expect((await uv.uninstall("kaggle", "--dry-run")).results).toMatchObject([
      { status: "planned", parts: [{ detail: "uv tool uninstall kaggle" }] },
    ]);
    const gimp = computer("win32 choco", [["choco list", "gimp|3.0"]]);
    expect((await gimp.uninstall("gimp", "--dry-run")).results[0]?.notes).toEqual([
      "Also used by: local-media-edit",
    ]);
  });

  it("says in the list what can be removed", async () => {
    const at = computer(WINGET[0], [
      [WINGET[1], `${WINGET[2]}\r\nGit and more    Git.Git     2.55.0    2.56.1    winget`],
    ]);
    await runCli(["machine", "list", "git", "vlc", "gimp", "--json"], at.context);
    const { items } = JSON.parse(at.context.out()) as { items: object[] };
    expect(items).toMatchObject([
      { id: "git", isInstalled: true, canUninstall: false },
      { id: "vlc", isInstalled: true, canUninstall: true },
      { id: "gimp", isInstalled: false, canUninstall: false },
    ]);
  });
});

describe("an app that Windows protects", () => {
  const EDGE: [string, string] = ["winget list", "Microsoft Edge  Microsoft.Edge  159.0.1  winget"];
  const key = (value: string): [string, string] => [
    "reg.exe query",
    `    NoRemove    REG_DWORD    ${value}`,
  ];

  it("is not touched, and the reason is said", async () => {
    const { uninstall, ran } = computer("win32 winget", [EDGE, key("0x1")]);
    const { results } = await uninstall("microsoft-edge", "--yes");
    expect(results[0]?.status).toBe("manual");
    expect(results[0]?.parts[0]?.detail).toMatch(/Windows does not allow.*European/);
    expect(ran).toEqual([]);
  });

  it("is removed where Windows allows it", async () => {
    const { uninstall, ran } = computer("win32 winget", [EDGE, key("0x0")]);
    await uninstall("microsoft-edge", "--yes");
    expect(ran[0]).toContain("winget uninstall --id Microsoft.Edge");
  });
});
