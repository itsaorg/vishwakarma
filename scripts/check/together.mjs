#!/usr/bin/env node

/** ==============================================================
 * ⚡ Checks together
 * ---------------------------------------------------------------
 * Runs npm scripts that do not depend on each other at the same
 * time. Shows the output of each one when it ends, so the lines
 * never mix. Every script runs to its end, and one that fails
 * makes the whole command fail.
 *
 * HOW TO RUN:
 *   npm run check:fast
 *   node scripts/check/together.mjs tsc:typecheck eslint:lint
 *
 * ---------------------------------------------------------------
 * Copyright 2025-2026 © Astitv Singh <https://github.com/astitvsingh>.
 * Author: Astitv Singh <https://github.com/astitvsingh>
 * SPDX-License-Identifier: Apache-2.0
 * ============================================================== */

/**
 * Runs npm scripts at the same time.
 *
 * @module together
 *
 * @example
 * // Type check and lint at once:
 * //   node scripts/check/together.mjs tsc:typecheck eslint:lint
 */

import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import process from "node:process";
import { boxBanner, boxDone, logError, logOk, repoRoot } from "../lib/tool-lib.mjs";

/** Script names only, because npm needs a shell on Windows. */
const NAME = /^[\w:.-]+$/;
const names = process.argv.slice(2);

/**
 * Runs one npm script and keeps its output.
 *
 * @param {string} name - A script of `package.json`.
 * @returns {Promise<boolean>} Whether it passed.
 */
function runScript(name) {
  const start = Date.now();
  return new Promise((resolve) => {
    const child = spawn(`npm run -s ${name}`, {
      cwd: repoRoot,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
      // The output goes through a pipe, so programs need a hint to keep their colours.
      env: process.stdout.isTTY ? { ...process.env, FORCE_COLOR: "1" } : process.env,
    });
    const output = [];
    child.stdout.on("data", (data) => output.push(data));
    child.stderr.on("data", (data) => output.push(data));
    child.on("error", (error) => output.push(Buffer.from(`${error.message}\n`)));
    child.on("close", (code) => {
      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      process.stdout.write(Buffer.concat(output));
      if (code === 0) {
        logOk(`${name} (${seconds} s)`);
      } else {
        logError(`${name} failed (${seconds} s)`);
      }
      resolve(code === 0);
    });
  });
}

if (names.length === 0 || !names.every((name) => NAME.test(name))) {
  logError("Pass the names of npm scripts, such as tsc:typecheck eslint:lint.");
  process.exit(1);
}

boxBanner(`▶️  ${names.length} checks together`);
const results = await Promise.all(names.map(runScript));
if (results.includes(false)) {
  process.exitCode = 1;
} else {
  boxDone("All passed");
}
