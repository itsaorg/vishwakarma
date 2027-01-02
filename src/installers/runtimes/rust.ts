// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const rust = defineInstaller({
  id: "rust",
  category: "runtimes",
  title: "Rust",
  about: "Compiler and packages for Rust",
  parts: () => [
    {
      name: "rustup",
      commands: ["rustup"],
      packages: { winget: "Rustlang.Rustup", choco: "rustup.install", scoop: "rustup" },
      // Homebrew and Linux packages leave out the toolchain, so rustup's own script runs there.
      vendor: "rustup",
      selfUpdate: ["rustup", "update"],
      sizeBytes: 2 * 1024 ** 3,
      page: "https://rustup.rs",
    },
  ],
});
