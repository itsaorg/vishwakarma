// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const claudeDesktop = defineInstaller({
  id: "claude-desktop",
  category: "ai-agents",
  title: "Claude Desktop",
  about: "The app of Anthropic",
  kind: "app",
  // Agents work with the command-line tool, so the app is a choice of the person.
  onRequest: true,
  parts: () => [
    {
      name: "claude-desktop",
      paths: ["/Applications/Claude.app"],
      packages: { winget: "Anthropic.Claude", choco: "claude", brew: "claude" },
      page: "https://claude.com/download",
    },
  ],
});
