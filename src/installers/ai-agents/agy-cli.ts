// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const agyCli = defineInstaller({
  id: "agy-cli",
  category: "ai-agents",
  title: "Antigravity CLI",
  about: "Agent of Google for the terminal",
  parts: () => [
    {
      name: "agy",
      commands: ["agy"],
      paths: ["%LOCALAPPDATA%/agy/bin/agy.exe"],
      packages: { winget: "Google.AntigravityCLI", brew: "antigravity-cli" },
      page: "https://antigravity.google/product/antigravity-cli",
    },
  ],
  signIn: { login: ["agy", "login"], check: ["login", "--status"] },
});
