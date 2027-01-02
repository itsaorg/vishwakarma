// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { KnownPackage, PackageManager, PackageManagerId } from "../types/index.js";

const UCRT64 = "mingw-w64-ucrt-x86_64-";
const any = (): boolean => true;

type Read = PackageManager["inventory"][number]["read"];

/** Reads lines by a pattern for the name, the version and, when there is one, the newer version. */
const columns =
  (pattern: RegExp) =>
  (output: string): [string, KnownPackage][] =>
    output.split(/\r?\n/).flatMap((line) => {
      const [, name, version, latest] = pattern.exec(line.trim()) ?? [];
      return name ? [[name, { version: version || null, latest: latest ?? null }]] : [];
    });

/**
 * Reads the table of winget. Its headings are in the language of Windows and its columns move, so
 * only the ids that are asked for tell where the versions are.
 */
const readWinget: Read = (output, names) => {
  const wanted = new Map(names.map((name) => [name.toLowerCase(), name]));
  const found = new Map<string, KnownPackage>();
  for (const line of output.split(/[\r\n]+/)) {
    // Versions such as "< 1.2" and "> 1.2" are one word.
    const words = line
      .replace(/([<>]) /g, "$1")
      .trim()
      .split(/\s+/);
    const at = words.findIndex((word) => wanted.has(nameOf(word)));
    const name = wanted.get(nameOf(words[at] ?? ""));
    const [version, ...rest] = words.slice(at + 1);
    if (at < 1 || name === undefined || version === undefined) {
      continue;
    }
    const latest = rest.length > 1 ? (rest[0] ?? null) : null;
    // The same app can be there twice. The one that winget would update counts.
    if (!found.has(name) || latest !== null) {
      found.set(name, { version, latest });
    }
  }
  return [...found];
};

/** The id of a package. An app of the Microsoft Store has its version and its maker in there too. */
const nameOf = (word: string): string => word.toLowerCase().replace(/^msix\\([^_]+)_.*$/, "$1");

const PACMAN: PackageManager["inventory"] = [
  { command: ["pacman", "-Q"], read: columns(/^(\S+) (\S+)$/) },
  { command: ["pacman", "-Qu"], read: columns(/^(\S+) (\S+) -> (\S+)/) },
];

/** The native package managers, in the order each system tries them. */
export const MANAGERS: readonly PackageManager[] = [
  {
    id: "winget",
    platform: "win32",
    accepts: any,
    install: (name) => ["winget", ...wingetArgs("install", name)],
    update: (name) => ["winget", ...wingetArgs("upgrade", name)],
    remove: (name) =>
      [
        ...["winget", "uninstall", "--id", name, "--exact", "--source", "winget"],
        ...["--accept-source-agreements", "--disable-interactivity"],
      ] as [string, ...string[]],
    query: (name) => [
      "winget",
      "list",
      "--id",
      name,
      "--exact",
      "--accept-source-agreements",
      "--disable-interactivity",
    ],
    inventory: [
      {
        command: ["winget", "list", "--accept-source-agreements", "--disable-interactivity"],
        read: readWinget,
      },
    ],
    needsRoot: false,
  },
  {
    id: "choco",
    platform: "win32",
    accepts: any,
    install: (name) => ["choco", "install", name, "--yes", "--no-progress"],
    update: (name) => [
      "choco",
      "upgrade",
      name,
      "--yes",
      "--no-progress",
      "--fail-on-not-installed",
    ],
    remove: (name) => ["choco", "uninstall", name, "--yes", "--no-progress"],
    query: (name) => ["choco", "list", name, "--exact", "--limit-output"],
    inventory: [
      { command: ["choco", "list", "--limit-output"], read: columns(/^([^|]+)\|([^|]+)$/) },
      {
        command: ["choco", "outdated", "--limit-output"],
        read: columns(/^([^|]+)\|([^|]+)\|([^|]+)\|/),
      },
    ],
    needsRoot: false,
  },
  {
    id: "scoop",
    platform: "win32",
    accepts: any,
    // Scoop is a .cmd file, which Node only starts through cmd.exe.
    install: (name) => ["cmd.exe", "/d", "/c", "scoop", "install", name],
    update: (name) => ["cmd.exe", "/d", "/c", "scoop", "update", name],
    remove: (name) => ["cmd.exe", "/d", "/c", "scoop", "uninstall", name],
    query: (name) => ["cmd.exe", "/d", "/c", "scoop", "prefix", name],
    inventory: [
      {
        command: ["cmd.exe", "/d", "/c", "scoop", "list"],
        read: columns(/^([\w.-]+)\s+(\d\S*)\s/),
      },
      {
        command: ["cmd.exe", "/d", "/c", "scoop", "status"],
        read: columns(/^([\w.-]+)\s+(\d\S*)\s+(\d\S*)/),
      },
    ],
    needsRoot: false,
  },
  {
    id: "pacman",
    platform: "win32",
    accepts: (name) => name.startsWith(UCRT64),
    install: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    update: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    remove: (name) => ["pacman", "-R", "--noconfirm", name],
    query: (name) => ["pacman", "-Q", name],
    inventory: PACMAN,
    needsRoot: false,
  },
  {
    id: "brew",
    platform: "darwin",
    accepts: any,
    install: (name) => ["brew", "install", name],
    update: (name) => ["brew", "upgrade", name],
    // Without this, Homebrew also removes other packages that it thinks nobody needs.
    remove: (name) => ["env", "HOMEBREW_NO_AUTOREMOVE=1", "brew", "uninstall", name],
    query: (name) => ["brew", "list", "--versions", name],
    inventory: [
      { command: ["brew", "list", "--versions"], read: columns(/^(\S+) (?:.* )?(\S+)$/) },
      {
        command: ["brew", "outdated", "--verbose"],
        read: columns(/^(\S+) \((?:.*, )?([^)]+)\) (?:<|!=) (\S+)/),
      },
    ],
    needsRoot: false,
  },
  {
    id: "apt",
    platform: "linux",
    accepts: any,
    install: (name) => ["apt-get", "install", "-y", name],
    update: (name) => ["apt-get", "install", "-y", "--only-upgrade", name],
    // `apt-get remove` would also remove every package that needs this one. This one refuses.
    remove: (name) => ["dpkg", "--remove", name],
    query: (name) => ["dpkg-query", "--show", "--showformat=${db:Status-Status}", name],
    inventory: [
      {
        command: [
          "dpkg-query",
          "--show",
          "--showformat=${db:Status-Status} ${Package} ${Version}\n",
        ],
        read: columns(/^installed (\S+) (\S+)$/),
      },
      {
        command: ["apt", "list", "--upgradable"],
        // The new version comes first here, so only that one is taken.
        read: (output) =>
          columns(/^([^/\s]+)\/\S+ ()(\S+) /)(output).map(([name, { latest }]) => [
            name,
            { version: null, latest },
          ]),
      },
    ],
    needsRoot: true,
  },
  {
    id: "dnf",
    platform: "linux",
    accepts: any,
    install: (name) => ["dnf", "install", "-y", name],
    update: (name) => ["dnf", "upgrade", "-y", name],
    // The same as with apt: `dnf remove` would take other packages with it.
    remove: (name) => ["rpm", "--erase", name],
    query: (name) => ["rpm", "-q", name],
    inventory: [
      {
        command: ["rpm", "--query", "--all", "--queryformat", "%{NAME} %{VERSION}-%{RELEASE}\n"],
        read: columns(/^(\S+) (\S+)$/),
      },
      {
        command: ["dnf", "check-update", "--quiet"],
        read: columns(/^(\S+)\.\w+ +()(\S+) +\S+$/),
      },
    ],
    needsRoot: true,
  },
  {
    id: "pacman",
    platform: "linux",
    accepts: any,
    install: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    update: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    remove: (name) => ["pacman", "-R", "--noconfirm", name],
    query: (name) => ["pacman", "-Q", name],
    inventory: PACMAN,
    needsRoot: true,
  },
];

/** The command that proves a manager is there. */
export function managerCommand(id: PackageManagerId): string {
  return id === "apt" ? "apt-get" : id;
}

/** winget needs an exact id and accepted agreements to run without questions. */
function wingetArgs(verb: string, name: string): string[] {
  return [
    verb,
    "--id",
    name,
    "--exact",
    "--source",
    "winget",
    "--accept-source-agreements",
    "--accept-package-agreements",
    "--disable-interactivity",
  ];
}
