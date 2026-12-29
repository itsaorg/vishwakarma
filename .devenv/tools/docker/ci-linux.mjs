#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Runs every CI step on Linux in a throwaway Docker container, against the committed code.
 * The repo is copied in as a Git bundle, so nothing on this machine is mounted or changed.
 *
 * HOW TO RUN:
 *   npm run docker:ci:linux
 *   npm run docker:ci:linux -- --dry-run
 *
 * @module docker-ci-linux
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
  repoRoot,
  run,
} from "../../lib/tool-lib.mjs";

/** The same steps as the Linux job in `.github/workflows/ci.yml`. */
export const CI_STEPS = [
  "npm clean-install",
  "npm run check",
  "npm run vk -- config validate --json",
  "npm run vitest:coverage",
  "npm run npm:pack:smoke",
];

/**
 * Builds the script the container runs. The steps run as the unprivileged `node` user.
 *
 * @param {string[]} steps - Commands, in order.
 * @returns {string} Bash script.
 */
export function containerScript(steps) {
  const inner = [
    "set -eu",
    "git clone -q /tmp/repo.bundle ~/repo",
    "cd ~/repo",
    ...steps.map((step) => `echo "::step ${step}"; ${step}`),
  ].join("\n");
  return [
    "set -eu",
    "cat > /tmp/repo.bundle",
    "apt-get update -qq >/dev/null",
    "apt-get install -y -qq --no-install-recommends git ca-certificates >/dev/null 2>&1",
    `su node -s /bin/bash -c '${inner}'`,
  ].join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  boxBanner("🐧 Linux CI in Docker");
  const major = readFileSync(path.join(repoRoot, ".nvmrc"), "utf8").trim();
  const image = `node:${major}-slim`;
  const args = ["run", "--rm", "-i", "--init", "-e", "CI=true", image, "bash", "-c"];
  const sha = run("git rev-parse HEAD", { inherit: false });
  if (run("git status --porcelain", { inherit: false })) {
    logInfo("Uncommitted changes are not part of this run.");
  }
  logGo(`${sha} on ${image}`);
  if (forwardedArgs().includes("--dry-run")) {
    CI_STEPS.forEach((step) => logInfo(step));
    logSkip("Nothing was run.");
    process.exit(0);
  }
  const bundle = spawnSync("git", ["bundle", "create", "-q", "-", "HEAD"], {
    cwd: repoRoot,
    maxBuffer: 512 * 1024 * 1024,
  });
  if (bundle.status !== 0) {
    logError(`git bundle failed: ${String(bundle.stderr)}`);
    process.exit(1);
  }
  const result = spawnSync("docker", [...args, containerScript(CI_STEPS)], {
    input: bundle.stdout,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.status !== 0) {
    logError(result.error ? `docker did not start: ${result.error.message}` : "Linux CI failed.");
    process.exit(1);
  }
  logOk(`Every CI step passed on Linux at ${sha}.`);
  boxDone("Linux CI in Docker");
}
