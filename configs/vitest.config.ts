/** ==============================================================
 * 🧪 Vitest config
 * ---------------------------------------------------------------
 * Test pool, include globs, and coverage reporters.
 *
 * HOW TO RUN:
 *   npm run vitest:run
 *
 * ---------------------------------------------------------------
 * Copyright 2025-2026 © Astitv Singh <https://github.com/astitvsingh>.
 * Author: Astitv Singh <https://github.com/astitvsingh>
 * SPDX-License-Identifier: Apache-2.0
 * ============================================================== */

import { defineConfig } from "vitest/config";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  root,
  test: {
    pool: "vmForks",
    globalSetup: "tests/global-setup.ts",
    // Tests with real Git repos start many processes, which is slow on Windows.
    testTimeout: process.env.CI ? 60_000 : 180_000,
    // Measured on a laptop: 78 seconds with 75%, 97 with 50%. Some cores stay free for other work.
    ...(process.env.CI ? {} : { maxWorkers: "75%" }),
    include: [
      "tests/unit/**/*.test.ts",
      "tests/integration/**/*.test.ts",
      "tests/consumer/**/*.test.ts",
      "tests/scripts/**/*.test.mjs",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.ts"],
      thresholds: {
        "src/config/**": { lines: 90 },
        "src/doctor/**": { lines: 90 },
        "src/hardware/**": { lines: 90 },
        "src/installers/**": { lines: 90 },
        "src/path/**": { lines: 90 },
        "src/provisioner/**": { lines: 90 },
        "src/handoff/**": { lines: 90 },
        "src/board/**": { lines: 90 },
        "src/git-flow/**": { lines: 90 },
        "src/hooks/**": { lines: 90 },
        "src/ssh/**": { lines: 90 },
        "src/mode/**": { lines: 90 },
      },
    },
  },
});
