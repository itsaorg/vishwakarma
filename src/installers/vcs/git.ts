// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const git = defineInstaller({
  id: "git",
  category: "vcs",
  title: "Git",
  about: "Saves every version of your code",
  base: true,
  parts: () => [
    {
      name: "git",
      commands: ["git"],
      packages: {
        winget: "Git.Git",
        choco: "git",
        scoop: "git",
        brew: "git",
        apt: "git",
        dnf: "git",
        pacman: "git",
      },
      closeFirst: (found) =>
        /^(.+?)\\(?:cmd|bin|(?:mingw64|clangarm64|usr)\\bin)\\git\.exe$/i.exec(found)?.[1] ?? null,
      page: "https://git-scm.com/downloads",
    },
  ],
});
