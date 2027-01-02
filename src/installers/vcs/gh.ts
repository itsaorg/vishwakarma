// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const gh = defineInstaller({
  id: "gh",
  category: "vcs",
  title: "GitHub CLI",
  about: "GitHub in the terminal",
  base: true,
  parts: () => [
    {
      name: "gh",
      commands: ["gh"],
      packages: {
        winget: "GitHub.cli",
        choco: "gh",
        scoop: "gh",
        brew: "gh",
        apt: "gh",
        dnf: "gh",
        pacman: "github-cli",
      },
      page: "https://cli.github.com",
    },
  ],
  signIn: {
    login: ["gh", "auth", "login", "--hostname", "github.com"],
    check: ["auth", "status", "--active", "--hostname", "github.com"],
  },
  notes: () => ["Sign in with: vk machine signin gh"],
});
