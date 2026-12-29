// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { PackageManager, PackageManagerId } from "../types/index.js";

const UCRT64 = "mingw-w64-ucrt-x86_64-";
const any = (): boolean => true;

/** The native package managers, in the order each system tries them. */
export const MANAGERS: readonly PackageManager[] = [
  {
    id: "winget",
    platform: "win32",
    accepts: any,
    install: (name) => ["winget", ...wingetArgs("install", name)],
    update: (name) => ["winget", ...wingetArgs("upgrade", name)],
    query: (name) => [
      "winget",
      "list",
      "--id",
      name,
      "--exact",
      "--accept-source-agreements",
      "--disable-interactivity",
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
    query: (name) => ["choco", "list", name, "--exact", "--limit-output"],
    needsRoot: false,
  },
  {
    id: "scoop",
    platform: "win32",
    accepts: any,
    // Scoop is a .cmd file, which Node only starts through cmd.exe.
    install: (name) => ["cmd.exe", "/d", "/c", "scoop", "install", name],
    update: (name) => ["cmd.exe", "/d", "/c", "scoop", "update", name],
    query: (name) => ["cmd.exe", "/d", "/c", "scoop", "prefix", name],
    needsRoot: false,
  },
  {
    id: "pacman",
    platform: "win32",
    accepts: (name) => name.startsWith(UCRT64),
    install: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    update: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    query: (name) => ["pacman", "-Q", name],
    needsRoot: false,
  },
  {
    id: "brew",
    platform: "darwin",
    accepts: any,
    install: (name) => ["brew", "install", name],
    update: (name) => ["brew", "upgrade", name],
    query: (name) => ["brew", "list", "--versions", name],
    needsRoot: false,
  },
  {
    id: "apt",
    platform: "linux",
    accepts: any,
    install: (name) => ["apt-get", "install", "-y", name],
    update: (name) => ["apt-get", "install", "-y", "--only-upgrade", name],
    query: (name) => ["dpkg-query", "--show", "--showformat=${db:Status-Status}", name],
    needsRoot: true,
  },
  {
    id: "dnf",
    platform: "linux",
    accepts: any,
    install: (name) => ["dnf", "install", "-y", name],
    update: (name) => ["dnf", "upgrade", "-y", name],
    query: (name) => ["rpm", "-q", name],
    needsRoot: true,
  },
  {
    id: "pacman",
    platform: "linux",
    accepts: any,
    install: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    update: (name) => ["pacman", "-S", "--needed", "--noconfirm", name],
    query: (name) => ["pacman", "-Q", name],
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
