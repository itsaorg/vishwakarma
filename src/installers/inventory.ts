// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { npm } from "../npm/client.js";
import { availableManagers, planPackage } from "../provisioner/plan.js";
import type {
  CliContext,
  InstallContext,
  Installer,
  InventoryItem,
  KnownPackage,
  PackageManagerId,
  PartState,
  ToolPart,
} from "../types/index.js";
import { isRecord } from "../util/read-json.js";
import { compareVersions } from "../util/version.js";
import { VENDORS } from "../provisioner/vendor-script.js";
import { findFile, findProbe, locate } from "./find-part.js";
import { PROTECTED, removalOf, uvToolOf } from "./removal.js";

const LIST_MS = 90_000;
const VERSION = /\d+(?:\.\d+)+/;

/** What one package manager knows: each installed package, with a newer version if there is one. */
type Packages = Map<string, KnownPackage>;

/** Reads JSON that a program printed. Anything else counts as nothing. */
function parse(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

/** The global packages of npm. */
function readNpm(cli: CliContext): Packages {
  const ask = (...args: string[]) =>
    parse(npm(cli, cli.cwd, [...args, "--global", "--json"]).stdout);
  const { dependencies } = ask("ls", "--depth=0");
  const newer = ask("outdated");
  const entries = Object.entries(isRecord(dependencies) ? dependencies : {});
  return new Map(
    entries.map(([name, entry]) => {
      const version = isRecord(entry) && typeof entry.version === "string" ? entry.version : null;
      const found = newer[name];
      const latest = isRecord(found) && typeof found.latest === "string" ? found.latest : version;
      return [name, { version, latest }];
    }),
  );
}

/** The tools that uv installed. */
function readUv(cli: CliContext): Set<string> {
  const uv = locate(cli, "uv");
  const { stdout } = uv ? cli.exec(uv, ["tool", "list"], cli.cwd) : { stdout: "" };
  return new Set([...stdout.matchAll(/^([\w.-]+) v\d/gm)].map(([, name]) => name ?? ""));
}

/** Asks every package manager of this machine once, because one question per app takes minutes. */
function readPackages(
  cli: CliContext,
  namesOf: (manager: PackageManagerId) => string[],
): Map<string, Packages> {
  const all = new Map<string, Packages>();
  for (const { id, inventory } of availableManagers(cli)) {
    const found: Packages = new Map();
    for (const { command, read } of inventory) {
      const [file, ...args] = command;
      const { stdout } = cli.exec(file, args, cli.cwd, undefined, LIST_MS);
      for (const [name, { version, latest }] of read(stdout, namesOf(id))) {
        const known = found.get(name.toLowerCase());
        found.set(name.toLowerCase(), {
          version: version ?? known?.version ?? null,
          latest: latest ?? known?.latest ?? null,
        });
      }
    }
    all.set(id, found);
  }
  return all;
}

/** The version that a command-line tool prints about itself. */
function askVersion(file: string, cli: CliContext): string | null {
  const { stdout, stderr } = cli.exec(file, ["--version"], cli.cwd);
  return VERSION.exec(stdout)?.[0] ?? VERSION.exec(stderr)?.[0] ?? null;
}

const isNewer = (latest: string | null, version: string | null): boolean => {
  if (latest === null || version === null || latest === version) {
    return false;
  }
  const clean = (text: string): string | undefined => /\d+\.\d+\.\d+/.exec(text)?.[0];
  const [a, b] = [clean(latest), clean(version)];
  // Package managers compare their own kind of versions themselves.
  return a === undefined || b === undefined || a === b || compareVersions(a, b) > 0;
};

/** Looks at many tools at once, and says what is installed and what has a newer version. */
export function takeInventory(
  installers: readonly Installer[],
  context: InstallContext,
): InventoryItem[] {
  const { cli, arch } = context;
  const all = installers.map((installer) => ({ installer, parts: installer.partsOf(context) }));
  // Only the names of one manager, because "git" of apt also is a word in the table of winget.
  const namesOf = (manager: PackageManagerId): string[] =>
    all.flatMap(({ parts }) =>
      parts.flatMap(({ packages, store }) =>
        [packages?.[manager], manager === "winget" ? store : undefined].filter(
          (name) => name !== undefined,
        ),
      ),
    );
  const managers = readPackages(cli, namesOf);
  const modules = all.some(({ parts }) => parts.some((part) => part.npm))
    ? readNpm(cli)
    : (new Map() as Packages);

  const uvTools = all.some(({ parts }) => parts.some((part) => uvToolOf(part) !== null))
    ? readUv(cli)
    : new Set<string>();

  const lookAt = (part: ToolPart, isApp: boolean): PartState => {
    const { name } = part;
    for (const [id, packages] of managers) {
      const known =
        packages.get(part.packages?.[id as keyof typeof part.packages]?.toLowerCase() ?? "") ??
        null;
      if (known) {
        const { version, latest } = known;
        const hasUpdate = latest !== null && latest !== version;
        return {
          name,
          isInstalled: true,
          version,
          latest: latest ?? version,
          hasUpdate,
          source: id,
        };
      }
    }
    const inStore = part.store && managers.get("winget")?.get(part.store.toLowerCase());
    if (inStore) {
      const { version } = inStore;
      return { name, isInstalled: true, version, latest: null, hasUpdate: false, source: "store" };
    }
    const file = findFile(part, cli);
    const own = part.npm === undefined ? undefined : modules.get(part.npm);
    if (own && (file || !part.commands)) {
      const hasUpdate = isNewer(own.latest, own.version);
      return { name, isInstalled: true, ...own, hasUpdate, source: "npm" };
    }
    const probe = file === null ? findProbe(part, cli) : null;
    if (file === null && probe === null) {
      return {
        name,
        isInstalled: false,
        version: null,
        latest: null,
        hasUpdate: false,
        source: null,
      };
    }
    // Some apps open a window instead of saying their version.
    const isCommand =
      file !== null && !isApp && (part.commands ?? []).some((one) => locate(cli, one));
    const version = isCommand ? askVersion(file, cli) : (VERSION.exec(probe ?? "")?.[0] ?? null);
    const latest = part.registry
      ? npm(cli, cli.cwd, ["view", part.registry, "version"]).stdout.trim() || null
      : null;
    const hasUpdate = isNewer(latest, version);
    const source = uvTools.has(uvToolOf(part) ?? "") ? "uv" : "itself";
    return { name, isInstalled: true, version, latest, hasUpdate, source };
  };

  /** Whether `vk machine install` can do it here, and does not only show a page. */
  const canInstall = (part: ToolPart): boolean =>
    Boolean(
      planPackage(part.packages ?? {}, "install", cli) ??
      part.release?.file(cli.platform, arch) ??
      (part.vendor && VENDORS[part.vendor][cli.platform === "win32" ? "ps1" : "sh"]) ??
      part.npm ??
      part.uv,
    );

  return all.map(({ installer, parts }) => {
    const { id, title, about, category, kind = "tool" } = installer;
    const states = parts.map((part) => lookAt(part, kind === "app"));
    const first =
      states.find(({ hasUpdate }) => hasUpdate) ?? states.find((one) => one.isInstalled);
    return {
      ...{ id, title, about, category, kind },
      isInstalled: first !== undefined,
      version: first?.version ?? null,
      latest: first?.latest ?? null,
      hasUpdate: first?.hasUpdate ?? false,
      source: first?.source ?? null,
      canInstall: parts.some(canInstall),
      canUninstall:
        !PROTECTED.has(id) &&
        parts.some((part, at) => {
          const state = states[at];
          return state !== undefined && removalOf(part, state, cli) !== null;
        }),
      page: parts[0]?.page ?? "",
      parts: states,
    };
  });
}
