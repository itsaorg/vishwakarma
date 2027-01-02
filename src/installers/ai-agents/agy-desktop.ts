// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const agyDesktop = defineInstaller({
  id: "agy-desktop",
  category: "ai-agents",
  title: "Antigravity",
  about: "Code editor of Google with agents",
  kind: "app",
  parts: () => [
    {
      name: "antigravity",
      paths: [
        "%LOCALAPPDATA%/Programs/Antigravity/Antigravity.exe",
        "/Applications/Antigravity.app",
      ],
      packages: { winget: "Google.Antigravity", choco: "antigravity", brew: "antigravity" },
      page: "https://antigravity.google/download",
    },
  ],
});
