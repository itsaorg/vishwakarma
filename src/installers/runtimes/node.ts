// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const node = defineInstaller({
  id: "node",
  category: "runtimes",
  title: "Node.js",
  about: "Runs JavaScript, with npm",
  base: true,
  parts: () => [
    {
      name: "node",
      commands: ["node"],
      // apt and dnf can carry a version that is too old for vk.
      packages: {
        winget: "OpenJS.NodeJS.LTS",
        choco: "nodejs-lts",
        brew: "node",
        pacman: "nodejs",
      },
      page: "https://nodejs.org/en/download",
    },
  ],
});
