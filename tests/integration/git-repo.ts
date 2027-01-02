// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";
import { runCli } from "../../src/cli/program.js";
import type { CliContext, ExecResult } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { fakeContext, tempTree } from "../helpers.js";

// These tests use real Git in temp folders. A hook that runs them sets GIT_DIR and friends.
const saved = { ...process.env };
beforeAll(() => {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("GIT_")) Reflect.deleteProperty(process.env, key);
  }
  const config =
    "[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n";
  process.env.GIT_CONFIG_GLOBAL = path.join(tempTree({ gitconfig: config }), "gitconfig");
  process.env.GIT_CONFIG_NOSYSTEM = "1";
});
afterAll(() => {
  Object.assign(process.env, saved);
});

export const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

export const commit = (cwd: string, file: string, message = `add ${file}`): void => {
  writeFileSync(path.join(cwd, file), `${file}\n`);
  git(cwd, "add", ".");
  git(cwd, "commit", "-q", "-m", message);
};

export interface Setup {
  root: string;
  origin: string | null;
  /** What gh answers. */
  gh: Record<string, Partial<ExecResult> | ((args: string[]) => Partial<ExecResult>)>;
  calls: { args: string[]; input: string | undefined }[];
  vk: (args: string[], cwd?: string, extra?: Partial<CliContext>) => Promise<Answer>;
}
interface Answer {
  code: number;
  data: Record<string, unknown> & { error?: { message: string } };
}

const templates = new Map<boolean, string>();

/** Builds the repo that the tests copy, once per file. */
function template(withOrigin: boolean): string {
  const known = templates.get(withOrigin);
  if (known) return known;
  const top = tempTree();
  const root = path.join(top, "app");
  mkdirSync(root);
  git(root, "init", "-q");
  commit(root, "a");
  git(root, "switch", "-q", "-c", "develop");
  if (withOrigin) {
    const origin = path.join(top, "origin.git").replaceAll("\\", "/");
    git(top, "init", "-q", "--bare", origin);
    git(root, "remote", "add", "origin", origin);
    git(root, "push", "-q", "-u", "origin", "main", "develop");
  }
  templates.set(withOrigin, top);
  return top;
}

/** A repo with main and develop. With `github`, origin looks like GitHub but is a local folder. */
export function setup(kind: "local" | "remote" | "github", config: object = {}): Setup {
  const top = tempTree();
  const root = path.join(top, "app");
  const origin = kind === "local" ? null : path.join(top, "origin.git");
  // Git starts slowly on Windows, so every test copies one finished repo.
  const from = template(origin !== null);
  cpSync(from, top, { recursive: true });
  const file = path.join(root, ".git", "config");
  const slashes = (text: string): string => text.replaceAll("\\", "/");
  writeFileSync(file, readFileSync(file, "utf8").replaceAll(slashes(from), slashes(top)));
  if (Object.keys(config).length > 0) {
    writeFileSync(path.join(root, ".git", "info", "exclude"), ".vishwakarma/vk.json\n");
    mkdirSync(path.join(root, ".vishwakarma"), { recursive: true });
    writeFileSync(
      path.join(root, ".vishwakarma/vk.json"),
      JSON.stringify({ name: "app", ...config }),
    );
  }
  const gh: Setup["gh"] = {};
  const calls: Setup["calls"] = [];
  const vk: Setup["vk"] = async (args, cwd = root, extra = {}) => {
    const context = fakeContext({
      cwd,
      env: process.env,
      exec: (file, list, dir, input) => {
        if (file === "gh") {
          calls.push({ args: list, input });
          const answer = gh[list.slice(0, 2).join(" ")];
          const given = typeof answer === "function" ? answer(list) : answer;
          return { code: 1, stdout: "", stderr: "no", ...given };
        }
        if (kind === "github" && list.join(" ") === "remote get-url origin") {
          return { code: 0, stdout: "https://github.com/acme/app.git\n", stderr: "" };
        }
        return exec(file, list, dir, input);
      },
      run: ([file, ...list], dir) => spawnSync(file, list, { cwd: dir, stdio: "ignore" }).status,
      ...extra,
    });
    const code = await runCli([...args, "--json"], context);
    return { code, data: JSON.parse(context.out()) as Answer["data"] };
  };
  return { root, origin, gh, calls, vk };
}

export const branches = (root: string): string[] =>
  git(root, "branch", "--format=%(refname:short)")
    .split("\n")
    .filter((name) => !name.startsWith("("));
