// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const uv = defineInstaller({
  id: "uv",
  category: "runtimes",
  title: "uv",
  about: "Installs Python and its packages",
  base: true,
  parts: () => [
    {
      name: "uv",
      commands: ["uv"],
      packages: {
        winget: "astral-sh.uv",
        choco: "uv",
        scoop: "uv",
        brew: "uv",
        dnf: "uv",
        pacman: "uv",
      },
      vendor: "uv",
      selfUpdate: ["uv", "self", "update"],
      page: "https://docs.astral.sh/uv/",
    },
  ],
});
