// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import path from "node:path";
import { npmUser } from "../npm/client.js";
import { hasEntry } from "../path/entries.js";
import { binFolder } from "../path/ensure.js";
import { profileFile, shellFolder } from "../path/shell-profile.js";
import { MIN_FREE_BYTES } from "../provisioner/disk.js";
import { availableManagers } from "../provisioner/plan.js";
import type { CliContext, DevenvConfig, DoctorCheck, HardwareProfile } from "../types/index.js";
import { findCommand, pathFolders } from "../util/find-command.js";
import { isRecord, readJson } from "../util/read-json.js";

const ok = (id: string, detail: string): DoctorCheck => ({ id, state: "ok", detail, fix: null });
const bad = (id: string, state: "warn" | "fail", detail: string, fix: string): DoctorCheck => ({
  id,
  state,
  detail,
  fix,
});

/** Compares versions only as far as the wanted one goes, so "3.13" accepts 3.13.2. */
export function matchesVersion(actual: string, wanted: string): boolean {
  const parts = actual.split(".");
  return wanted.split(".").every((part, index) => parts[index] === part);
}

/** Commands that print the version of each runtime. The first that answers wins. */
const RUNTIME_COMMANDS: Record<string, string[]> = {
  python: ["python3", "python"],
  rust: ["rustc"],
  "c-cpp": ["gcc", "clang"],
};

/** Runs `<command> --version` and returns the first version number in the output. */
function versionOf(context: CliContext, command: string, args = ["--version"]): string | null {
  const result = context.exec(command, args, context.cwd);
  return result.code === 0
    ? (/\d+(?:\.\d+)+/.exec(`${result.stdout}\n${result.stderr}`)?.[0] ?? "installed")
    : null;
}

/** Node.js for `vk` itself, then every runtime the repo asks for. */
export function checkRuntimes(
  context: CliContext,
  config: DevenvConfig | null,
  node = process.versions.node,
): DoctorCheck[] {
  const wantedNode = config?.runtimes.node ?? "26";
  const checks = [
    matchesVersion(node, wantedNode)
      ? ok("runtime:node", `Node.js ${node}`)
      : bad(
          "runtime:node",
          "fail",
          `Node.js ${node} is running, but ${wantedNode} is needed.`,
          `Install Node.js ${wantedNode} from https://nodejs.org.`,
        ),
  ];
  for (const [name, wanted] of Object.entries(config?.runtimes ?? {})) {
    const commands = RUNTIME_COMMANDS[name];
    if (!commands || wanted === undefined) {
      continue;
    }
    const versions = commands.flatMap((command) => versionOf(context, command) ?? []);
    const match = versions.find((version) => matchesVersion(version, wanted));
    const found = versions[0] ? `${name} ${versions[0]} is installed` : `${name} is not installed`;
    checks.push(
      match
        ? ok(`runtime:${name}`, `${name} ${match}`)
        : bad(
            `runtime:${name}`,
            "fail",
            `${found}, but this repo needs ${wanted}.`,
            `Install ${name} ${wanted}.`,
          ),
    );
  }
  return checks;
}

/** Git, Git Flow, the gh CLI and a package manager. */
export function checkTools(context: CliContext): DoctorCheck[] {
  const tool = (
    id: string,
    label: string,
    command: string,
    args: string[],
    state: "warn" | "fail",
    fix: string,
  ): DoctorCheck => {
    const version = versionOf(context, command, args);
    return version
      ? ok(`tool:${id}`, `${label} ${version}`)
      : bad(`tool:${id}`, state, `${label} was not found.`, fix);
  };
  const managers = availableManagers(context).map((manager) => manager.id);
  return [
    tool("git", "Git", "git", ["--version"], "fail", "Install Git from https://git-scm.com."),
    tool(
      "git-flow",
      "Git Flow",
      "git",
      ["flow", "version"],
      "warn",
      "Run: vk machine install git-flow",
    ),
    tool("gh", "GitHub CLI", "gh", ["--version"], "warn", "Run: vk machine install gh"),
    managers.length > 0
      ? ok("tool:package-manager", managers.join(", "))
      : bad(
          "tool:package-manager",
          "warn",
          "No supported package manager was found.",
          "Install winget, Homebrew, apt, dnf or pacman, whichever fits this system.",
        ),
  ];
}

/** The folder for verified downloads, and `vk` itself. */
export function checkPath(context: CliContext): DoctorCheck[] {
  const { env, platform, home } = context;
  const folder = binFolder(home);
  const value = pathFolders(env, platform).join(platform === "win32" ? ";" : ":");
  const line = `export PATH="${shellFolder(folder, home, platform)}:$PATH"`;
  const fix =
    platform === "win32"
      ? `Add ${folder} to your user PATH, and this line to ~/.bashrc for Git Bash: ${line}`
      : `Add this line to ${profileFile(home, platform)}: ${line}`;
  return [
    !existsSync(folder) || hasEntry(value, folder, platform, env)
      ? ok("path:devenv-bin", existsSync(folder) ? `${folder} is on PATH` : "Not needed yet")
      : bad("path:devenv-bin", "warn", `${folder} is not on PATH.`, fix),
    findCommand(env, platform, "vk")
      ? ok("path:vk", "vk is on PATH")
      : bad(
          "path:vk",
          "warn",
          "There is no global vk on PATH.",
          "Install the package globally, or run vk through an npm script.",
        ),
  ];
}

/** Git identity, commit signing and hooks. */
export function checkGit(context: CliContext, root: string): DoctorCheck[] {
  const read = (key: string): string => {
    const result = context.exec("git", ["config", "--get", key], root);
    return result.code === 0 ? result.stdout.trim() : "";
  };
  const checks = ["user.name", "user.email"].map((key) =>
    read(key)
      ? ok(`git:${key}`, "Set")
      : bad(`git:${key}`, "fail", `Git has no ${key}.`, `git config --global ${key} "<value>"`),
  );
  checks.push(
    read("commit.gpgsign") === "true"
      ? ok("git:signing", "Commits are signed")
      : bad("git:signing", "warn", "Commits are not signed.", "Run: vk machine ssh"),
  );
  if (existsSync(path.join(root, ".git"))) {
    const hooks = context.exec("git", ["rev-parse", "--git-path", "hooks/pre-commit"], root);
    const file = hooks.code === 0 ? path.resolve(root, hooks.stdout.trim()) : "";
    checks.push(
      file && existsSync(file)
        ? ok("git:hooks", "The pre-commit hook is installed")
        : bad(
            "git:hooks",
            "warn",
            "This repo has no pre-commit hook.",
            "Run the repo's setup task, which installs its hooks.",
          ),
    );
  }
  return checks;
}

/** Whether gh is signed in. Only the exit code is used, because the output can hold a token. */
export function checkGithubAuth(context: CliContext): DoctorCheck[] {
  const { code } = context.exec("gh", ["auth", "status"], context.cwd);
  if (code === null) {
    return [];
  }
  return [
    code === 0
      ? ok("github:auth", "gh is signed in")
      : bad(
          "github:auth",
          "warn",
          "gh is not signed in, or GitHub is not reachable.",
          "gh auth login",
        ),
  ];
}

/** The npm sign-in, for a repo with a public package. */
export function checkNpmAuth(context: CliContext, root: string): DoctorCheck[] {
  const manifest = readJson(path.join(root, "package.json"));
  if (!isRecord(manifest) || typeof manifest.name !== "string" || manifest.private === true) {
    return [];
  }
  const user = npmUser(context, root);
  return [
    user === null
      ? bad(
          "npm:auth",
          "warn",
          "npm is missing or not signed in. Only publishing from this machine needs it.",
          "npm login",
        )
      : ok("npm:auth", `npm is signed in as ${user}`),
  ];
}

/** Drives that are too full for a download. */
export function checkDisks(hardware: HardwareProfile): DoctorCheck[] {
  return hardware.disks.map(({ mount, freeBytes }) => {
    const free = `${(freeBytes / 1024 ** 3).toFixed(1)} GB free`;
    return freeBytes >= MIN_FREE_BYTES
      ? ok(`disk:${mount}`, free)
      : bad(
          `disk:${mount}`,
          "warn",
          `Only ${free}.`,
          `Free up space on ${mount} before a download.`,
        );
  });
}
