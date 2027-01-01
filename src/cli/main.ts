#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { findLocalInstall } from "../handoff/find-local.js";
import { HANDOFF_ENV, runLocal } from "../handoff/run-local.js";
import { exec } from "../util/exec.js";
import { ownRoot } from "../util/own-package.js";
import { run, shell } from "../util/run.js";
import { runCli } from "./program.js";

/** Node.js leaves `isTTY` out when there is no terminal, whatever its types say. */
const isTerminal = ({ isTTY }: { isTTY?: boolean }): boolean => isTTY ?? false;

const args = process.argv.slice(2);
const handedOff = process.env[HANDOFF_ENV] !== undefined;
// Commands started from here may run in another repo, which has its own pinned copy.
Reflect.deleteProperty(process.env, HANDOFF_ENV);

// The guide belongs to the machine, and an older copy in a repo may not know it.
const local = handedOff || args[0] === "guide" ? null : findLocalInstall(process.cwd(), ownRoot);
process.exitCode = local
  ? runLocal(local, args, process.env)
  : await runCli(args, {
      cwd: process.cwd(),
      env: process.env,
      platform: process.platform,
      interactive: isTerminal(process.stdin) && isTerminal(process.stderr) && !process.env.CI,
      terminal: isTerminal(process.stderr) && !process.env.CI,
      exec,
      run,
      shell,
      stdin: () => (process.stdin.isTTY ? "" : readFileSync(0, "utf8")),
      fetch: globalThis.fetch,
      sleep: (ms) => delay(ms),
      home: homedir(),
      isRoot: process.getuid?.() === 0,
      stdout: (text) => process.stdout.write(text),
      stderr: (text) => process.stderr.write(text),
    });
