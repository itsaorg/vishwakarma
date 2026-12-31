// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import type { Advice, GuideRepo } from "../types/index.js";

/** The words after `git` or `gh` that can have a vk version. Every other command passes. */
export const GUIDED = [
  ...["clone", "commit", "push", "pull", "switch", "checkout"],
  ...["pr", "issue", "repo"],
] as const;

const TEXT = { type: "string" } as const;
const FLAG = { type: "boolean" } as const;

/** Reads the options that vk knows too. Null when there is another one, so the command passes. */
function read<T extends ParseArgsOptionsConfig>(args: string[], options: T) {
  try {
    return parseArgs({ args, options, allowPositionals: true, strict: true });
  } catch {
    return null;
  }
}

function clone(args: string[]): Advice | null {
  const known = read(args, { branch: { ...TEXT, short: "b" } });
  const { positionals = [], values } = known ?? {};
  if (positionals.length < 1 || positionals.length > 2) {
    return null;
  }
  const branch = values?.branch ? ["--branch", values.branch] : [];
  return {
    vk: ["vcs", "clone", ...positionals, ...branch],
    exact: true,
    why: "It also sets up the branches and hooks.",
  };
}

function commit(args: string[]): Advice | null {
  const known = read(args, {
    all: { ...FLAG, short: "a" },
    message: { ...TEXT, short: "m", multiple: true },
    file: { ...TEXT, short: "F" },
  });
  if (!known || known.positionals.length > 0 || known.values.file === "-") {
    return null;
  }
  const { all, message = [], file } = known.values;
  const text = message.join("\n\n");
  const source = file ? ["--file", file] : ["--message", text || "<message>"];
  return {
    vk: ["git:commit", ...(all ? ["--all"] : []), ...source],
    // Git's own --all leaves new files out, and vk adds them.
    exact: !all && (file !== undefined || text !== ""),
    why: all ? "Its --all also adds new files." : "It runs the checks of this repo.",
  };
}

function push(args: string[], repo: GuideRepo): Advice | null {
  const known = read(args, { "set-upstream": { ...FLAG, short: "u" } });
  const { type, branch } = repo.current();
  const [remote = "origin", name = branch, ...more] = known?.positionals ?? [];
  const isThisBranch = remote === "origin" && [branch, "HEAD"].includes(name) && more.length === 0;
  return known && type && isThisBranch
    ? {
        vk: [`gf:${type}:publish`],
        exact: false,
        why: "It pushes, and opens the pull request when there is none.",
      }
    : null;
}

function start(args: string[], repo: GuideRepo): Advice | null {
  const known = read(args, { create: { ...TEXT, short: "c" }, b: { ...TEXT, short: "b" } });
  const branch = known?.values.create ?? known?.values.b;
  const found = branch ? repo.flowOf(branch) : null;
  return found && known?.positionals.length === 0
    ? {
        vk: [`gf:${found.type}:start`, found.name, ...(found.type === "support" ? ["<from>"] : [])],
        exact: false,
        why: "It starts from the right branch, and links the issue.",
      }
    : null;
}

function pull(args: string[]): Advice | null {
  return args.length === 0
    ? { vk: ["git:pull"], exact: true, why: "It only moves the branch forward." }
    : null;
}

/** The rules for `gh pr` and `gh issue`. The commands that only read pass. */
function github([group = "", action = "", ...args]: string[], repo: GuideRepo): Advice | null {
  const command = `${group} ${action}`;
  const number = args.find((arg) => /^\d+$/.test(arg)) ?? "<number>";
  const plain = (vk: string[], why: string): Advice => ({ vk, exact: false, why });
  switch (command) {
    case "pr create": {
      const { type } = repo.current();
      return type
        ? plain([`gf:${type}:publish`, "--body-file", "<file>"], "It also links the issue.")
        : null;
    }
    case "pr merge":
      return args.some((arg) => ["--auto", "--disable-auto"].includes(arg))
        ? null
        : plain(
            ["gh:pr:review:merge", number, "--body-file", "<file>"],
            "It waits for green checks, and cleans up the branch.",
          );
    case "issue create":
      return plain(
        ["gh:issue:create", "--title", "<title>", "--body-file", "<file>"],
        "It suggests the name of the branch.",
      );
    case "pr comment":
    case "issue comment":
      return args.some((arg) => /^--(?:edit|delete)-last/.test(arg))
        ? null
        : plain(["gh:comment:create", number, "--body-file", "<file>"], "It asks first.");
    default:
      return null;
  }
}

const GIT_RULES: Record<string, (args: string[], repo: GuideRepo) => Advice | null> = {
  clone,
  commit,
  push,
  pull,
  switch: start,
  checkout: start,
};

/** Finds the vk version of a command, or null when it may run as it is. */
export function findAdvice(
  [program = "", ...rest]: string[],
  cwd: string,
  openRepo: (folder: string) => GuideRepo | null,
): Advice | null {
  const name = program.toLowerCase().replace(/\.exe$/, "");
  let folder = cwd;
  let args = rest;
  // Only -C can stand before the command. Any other option there means something special.
  while (name === "git" && args[0] === "-C" && args[1] !== undefined) {
    folder = path.resolve(folder, args[1]);
    args = args.slice(2);
  }
  const [word = "", ...more] = args;
  const isClone = name === "git" ? word === "clone" : word === "repo" && more[0] === "clone";
  if (isClone && (name === "git" || name === "gh")) {
    // vk has no -C, so a clone into another folder passes.
    return folder === cwd ? (name === "git" ? clone(more) : clone(more.slice(1))) : null;
  }
  const rule = name === "git" && Object.hasOwn(GIT_RULES, word) ? GIT_RULES[word] : undefined;
  if (!rule && !(name === "gh" && (word === "pr" || word === "issue"))) {
    return null;
  }
  const repo = openRepo(folder);
  if (!repo || repo.isMerging()) {
    return null;
  }
  const advice = rule ? rule(more, repo) : github(args, repo);
  return advice && folder !== cwd ? { ...advice, exact: false, folder } : advice;
}
