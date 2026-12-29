#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Tries real `vk` commands as root in a throwaway Linux container, so an install can be
 * tested without touching this machine. Each argument is one `vk` command line.
 *
 * HOW TO RUN:
 *   npm run docker:try -- "machine install gh --yes" "doctor"
 *
 * @module docker-try
 */

import { boxBanner, boxDone, forwardedArgs, logError } from "../../lib/tool-lib.mjs";
import { runInLinux } from "./lib.mjs";

boxBanner("🧪 Try vk in Docker");
const commands = forwardedArgs();
if (commands.length === 0) {
  logError('Pass at least one vk command, for example "machine install gh --yes".');
  process.exit(1);
}
const steps = [
  "npm clean-install >/dev/null",
  "npm run tsc:build >/dev/null",
  ...commands.map((command) => `node dist/cli/main.js ${command}`),
];
if (!runInLinux(steps, { root: true })) {
  logError("A command failed.");
  process.exit(1);
}
boxDone("Try vk in Docker");
