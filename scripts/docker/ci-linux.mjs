#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Runs every CI step on Linux in a throwaway Docker container, against the committed code.
 *
 * HOW TO RUN:
 *   npm run docker:ci:linux
 *   npm run docker:ci:linux -- --dry-run
 *
 * @module docker-ci-linux
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  boxBanner,
  boxDone,
  forwardedArgs,
  logError,
  logGo,
  logInfo,
  logOk,
  logSkip,
  run,
} from "../lib/tool-lib.mjs";
import { linuxImage, runInLinux } from "./lib.mjs";

/** The same steps as the Linux job in `.github/workflows/ci.yml`. */
export const CI_STEPS = [
  "npm clean-install",
  "npm run check",
  "npm run vk -- config validate --json",
  "npm run vitest:coverage",
  "npm run vk -- npm:pack:smoke",
];

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("🐧 Linux CI in Docker");
  const sha = run("git rev-parse HEAD", { inherit: false });
  if (run("git status --porcelain", { inherit: false })) {
    logInfo("Uncommitted changes are not part of this run.");
  }
  logGo(`${sha} on ${linuxImage()}`);
  if (forwardedArgs().includes("--dry-run")) {
    CI_STEPS.forEach((step) => logInfo(step));
    logSkip("Nothing was run.");
    process.exit(0);
  }
  if (!runInLinux(CI_STEPS)) {
    logError("Linux CI failed.");
    process.exit(1);
  }
  logOk(`Every CI step passed on Linux at ${sha}.`);
  boxDone("Linux CI in Docker");
}
