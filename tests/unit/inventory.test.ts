// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { catalog } from "../../src/installers/apps/catalog.js";
import { managerCommand, MANAGERS } from "../../src/provisioner/managers.js";
import type { InventoryItem, PackageManagerId } from "../../src/types/index.js";
import { runCli } from "../../src/cli/program.js";
import { fakeContext, tempTree } from "../helpers.js";

// Apps on the machine that runs the tests must not count.
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return {
    ...fs,
    existsSync: (file: string) => !/^[\\/](Applications|opt)\b/.test(file) && fs.existsSync(file),
  };
});

/** Real tables of each manager: an old one, a current one, and lines that are no package. */
const TABLES: Record<string, [string, string][]> = {
  "win32 winget": [
    [
      "winget list",
      [
        "   - \r   \\ \rName      Id      Version   Verfügbar Quelle",
        "-".repeat(60),
        "Git and more    Git.Git     2.55.0    2.56.1    winget",
        "VLC media player  VideoLAN.VLC   > 3.0.20  winget",
        "Cursor 0.45   Anysphere.Cursor  0.45.14   winget",
        "Grok Build (User)   Anysphere.Cursor  3.33.23  3.37.9  winget",
        "Spotify   MSIX\\SpotifyAB.SpotifyMusic_1.314.0_x64__zpdnekdrzrea0  1.314.0",
        "Brave   ARP\\Machine\\X86\\BraveSoftware Brave-Browser  159.1",
      ].join("\r\n"),
    ],
  ],
  "win32 choco": [
    ["choco list", "Chocolatey v2\ngit|2.55.0\nvlc|3.0.20"],
    ["choco outdated", "git|2.55.0|2.56.1|false"],
  ],
  "darwin brew": [
    ["brew list", "git 2.54.0 2.55.0\nvlc 3.0.20"],
    ["brew outdated", "git (2.54.0, 2.55.0) < 2.56.1"],
  ],
  "linux apt": [
    ["dpkg-query", "installed git 1:2.55.0-1\ndeinstall gimp 2.10\ninstalled vlc 3.0.20-1"],
    ["apt list", "Listing...\ngit/noble-updates 1:2.56.1-1 amd64 [upgradable from: 1:2.55.0-1]"],
  ],
  "linux dnf": [
    ["rpm --query", "git 2.55.0-1.fc44\nvlc 3.0.20-1.fc44"],
    ["dnf check-update", "\ngit.x86_64    2.56.1-1.fc44    updates"],
  ],
  "linux pacman": [
    ["pacman -Q", "git 2.55.0-1\nvlc 3.0.20-1"],
    ["pacman -Qu", "git 2.55.0-1 -> 2.56.1-1"],
  ],
};

/** A computer with one package manager, and with npm packages. */
function computer(name: string, more: Record<string, string> = {}) {
  const [platform, id] = name.split(" ") as [NodeJS.Platform, PackageManagerId];
  const asked: string[] = [];
  const context = fakeContext({
    platform,
    env: { PATH: tempTree({ [managerCommand(id)]: "" }) },
    exec: (file, args) => {
      const line = [file, ...args].join(" ");
      asked.push(line);
      const answers = [...(TABLES[name] ?? []), ...Object.entries(more)];
      // The longest match counts, because "pacman -Q" also starts "pacman -Qu".
      const [found] = answers
        .filter(([start]) => line.includes(start))
        .sort(([a], [b]) => b.length - a.length);
      return { code: found ? 0 : 1, stdout: found?.[1] ?? "", stderr: "" };
    },
  });
  return { context, asked };
}

async function list(at: ReturnType<typeof computer>, ...args: string[]) {
  const code = await runCli(["machine", "list", ...args, "--json"], at.context);
  const data = JSON.parse(at.context.out()) as {
    items: InventoryItem[];
    updates: string[];
    error?: { message: string };
  };
  return { code, ...data };
}

const onWindows = process.platform === "win32";
const names = Object.keys(TABLES).filter((name) => !onWindows || name.startsWith("win32"));

describe("vk machine list", () => {
  it.each(names)("reads the versions and updates of %s", async (name) => {
    const at = computer(name);
    const { items, updates } = await list(at, "git", "vlc", "gimp");
    const [git, vlc, gimp] = items;
    expect(git).toMatchObject({ isInstalled: true, hasUpdate: true });
    expect(git?.version).toContain("2.55.0");
    expect(git?.latest).toContain("2.56.1");
    expect(vlc).toMatchObject({ isInstalled: true, hasUpdate: false, kind: "app" });
    expect(vlc?.version).toContain("3.0.20");
    expect(gimp).toMatchObject({ isInstalled: false, version: null, canInstall: true });
    expect(updates).toEqual(["git"]);
  });

  it("asks each manager once, however many tools there are", async () => {
    const at = computer("win32 winget");
    const { items } = await list(at);
    expect(items.length).toBeGreaterThan(100);
    expect(at.asked.filter((line) => line.startsWith("winget"))).toHaveLength(1);
  });

  it("takes the copy that winget would update, and leaves the Store alone", async () => {
    const { items } = await list(
      computer("win32 winget"),
      "grok-build-desktop",
      "spotify",
      "--kind",
      "app",
    );
    expect(items).toMatchObject([
      {
        id: "grok-build-desktop",
        version: "3.33.23",
        latest: "3.37.9",
        hasUpdate: true,
        source: "winget",
      },
      { id: "spotify", version: "1.314.0", latest: null, hasUpdate: false, source: "store" },
    ]);
  });

  it("filters, and refuses what it does not know", async () => {
    const at = () => computer("win32 winget");
    const ids = async (...args: string[]) => (await list(at(), ...args)).items.map(({ id }) => id);
    expect(await ids("git", "vlc", "--kind", "tool")).toEqual(["git"]);
    expect(await ids("git", "vlc", "--updates")).toEqual(["git"]);
    expect(await ids("git", "gimp", "--installed")).toEqual(["git"]);
    expect((await list(at(), "--kind", "toy")).error?.message).toMatch(/tool/);
    expect((await list(at(), "nope")).error?.message).toMatch(/no installer/);
  });

  it("shows wrangler and doctl in the cloud group", async () => {
    const at = computer("win32 winget");
    const { items } = await list(at, "wrangler", "doctl");
    expect(items).toMatchObject([
      { id: "wrangler", category: "cloud", kind: "tool", canInstall: true },
      { id: "doctl", category: "cloud", kind: "tool", canInstall: true },
    ]);
  });
});

describe("the apps", () => {
  it("say what they are, have a page, and can be installed somewhere", () => {
    for (const app of catalog) {
      expect(app, app.id).toMatchObject({ kind: "app", onRequest: true });
      expect(app.about.length, app.id).toBeLessThan(60);
    }
    expect(MANAGERS.every(({ inventory }) => inventory.length > 0)).toBe(true);
  });
});
