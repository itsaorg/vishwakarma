// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CliContext } from "../../src/types/index.js";

export const FLAGS = { yes: false, json: false, dryRun: false, verbose: false };
const folders: string[] = [];
/** Call it after each test. */
export function removeRepos(): void {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** A repo with one target, a pretend Git, and a pretend program of the provider. */
export function startDeploy({
  target,
  env = {},
  interactive = true,
  branch = "feature/new-cart",
  dirty = false,
  answers = {},
  isPushed = true,
}: {
  target: object;
  env?: NodeJS.ProcessEnv;
  interactive?: boolean;
  branch?: string;
  dirty?: boolean;
  isPushed?: boolean;
  answers?: Record<string, { code?: number | null; stdout?: string; stderr?: string }>;
}) {
  const cwd = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-deploy-change-")));
  folders.push(cwd);
  mkdirSync(path.join(cwd, ".git"));
  mkdirSync(path.join(cwd, ".vishwakarma"));
  writeFileSync(path.join(cwd, ".git/HEAD"), "");
  const config = { name: "demo", deployments: { shop: target } };
  writeFileSync(path.join(cwd, ".vishwakarma/vk.json"), JSON.stringify(config));
  const asked: string[] = [];
  const watched: string[] = [];
  const sent: Record<string, unknown>[] = [];
  const printed = { out: "", err: "" };
  const context: CliContext = {
    ...{ cwd, env: { PATH: "", ...env }, platform: "linux", interactive, home: cwd, isRoot: false },
    exec: (file, args, _cwd, input) => {
      const line = [file, ...args].join(" ");
      if (line.startsWith("git ls-remote")) {
        return { code: isPushed ? 0 : 2, stdout: "", stderr: "" };
      }
      if (line.startsWith("git remote")) {
        return { code: 0, stdout: "https://github.com/acme/shop.git\n", stderr: "" };
      }
      if (file === "git") {
        const stdout = line.includes("status")
          ? dirty
            ? " M a.ts\n"
            : ""
          : line.includes("HEAD^{commit}")
            ? "abc1234def5678\n"
            : `${branch}\n`;
        return { code: 0, stdout, stderr: "" };
      }
      asked.push(line);
      if (input !== undefined) {
        sent.push(JSON.parse(input) as Record<string, unknown>);
      }
      const found = Object.entries(answers).find(([part]) => line.includes(part))?.[1];
      return { code: 0, stdout: "", stderr: "", ...found };
    },
    run: (command) => {
      watched.push(command.join(" "));
      return 0;
    },
    shell: () => 0,
    stdin: () => "",
    fetch: () => Promise.reject(new Error("no network in tests")),
    sleep: () => Promise.resolve(),
    stdout: (text) => {
      printed.out += text;
    },
    stderr: (text) => {
      printed.err += text;
    },
  };
  return { context, asked, watched, sent, printed };
}

/** A person who types this, and says yes or no. */
export const answer = (typed: string, yes = true) => ({
  confirm: () => Promise.resolve(yes),
  ask: () => Promise.resolve(typed),
});
