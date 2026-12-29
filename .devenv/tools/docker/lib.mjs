// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Runs commands on the committed code in a throwaway Linux container.
 * The repo goes in as a Git bundle, so nothing on this machine is mounted or changed.
 *
 * @module docker-lib
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { logError, repoRoot } from "../../lib/tool-lib.mjs";

/** The slim Debian image with the Node.js version of this repo. */
export function linuxImage() {
  const major = readFileSync(path.join(repoRoot, ".nvmrc"), "utf8").trim();
  return `node:${major}-slim`;
}

/**
 * Builds the script a container runs.
 *
 * @param {string[]} steps - Commands, in order.
 * @param {{ root?: boolean }} [options] - `root` keeps root, to try real installs.
 * @returns {string} Bash script.
 */
export function containerScript(steps, { root = false } = {}) {
  const inner = [
    "set -eu",
    "git clone -q /tmp/repo.bundle ~/repo",
    "cd ~/repo",
    ...steps.map((step) => `echo "::step ${step.replaceAll('"', "")}"; ${step}`),
  ].join("\n");
  const quoted = `'${inner.replaceAll("'", `'\\''`)}'`;
  return [
    "set -eu",
    "cat > /tmp/repo.bundle",
    "apt-get update -qq >/dev/null",
    "apt-get install -y -qq --no-install-recommends git curl ca-certificates openssh-client >/dev/null 2>&1",
    root ? `bash -c ${quoted}` : `su node -s /bin/bash -c ${quoted}`,
  ].join("\n");
}

/**
 * Runs the steps and returns whether all of them passed.
 *
 * @param {string[]} steps - Commands, in order.
 * @param {{ root?: boolean }} [options] - See `containerScript`.
 * @returns {boolean} True when every step passed.
 */
export function runInLinux(steps, options) {
  const bundle = spawnSync("git", ["bundle", "create", "-q", "-", "HEAD"], {
    cwd: repoRoot,
    maxBuffer: 512 * 1024 * 1024,
  });
  if (bundle.status !== 0) {
    logError(`git bundle failed: ${String(bundle.stderr)}`);
    return false;
  }
  const args = ["run", "--rm", "-i", "--init", "-e", "CI=true", linuxImage(), "bash", "-c"];
  const result = spawnSync("docker", [...args, containerScript(steps, options)], {
    input: bundle.stdout,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.error) {
    logError(`docker did not start: ${result.error.message}`);
  }
  return result.status === 0;
}
