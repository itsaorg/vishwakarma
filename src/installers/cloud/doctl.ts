// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const doctl = defineInstaller({
  id: "doctl",
  category: "cloud",
  title: "doctl",
  about: "DigitalOcean in the terminal",
  onRequest: true,
  parts: () => [
    {
      name: "doctl",
      commands: ["doctl"],
      packages: {
        winget: "DigitalOcean.Doctl",
        choco: "doctl",
        scoop: "doctl",
        brew: "doctl",
        dnf: "doctl",
        pacman: "doctl",
      },
      page: "https://docs.digitalocean.com/reference/doctl/how-to/install/",
    },
  ],
  signIn: { login: ["doctl", "auth", "login"], check: ["account", "get"] },
  notes: () => ["Sign in with: vk machine signin doctl"],
});
