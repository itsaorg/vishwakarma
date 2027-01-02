// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const grokBot = defineInstaller({
  id: "grok-bot",
  category: "ai-agents",
  title: "Grok Bot",
  about: "The chat app of xAI",
  kind: "app",
  parts: () => [
    {
      name: "grok-bot",
      paths: ["%ProgramFiles%/Grok Bot/Grok Bot.exe", "/Applications/Grok Bot.app"],
      packages: { winget: "xAI.GrokBot", brew: "grok-bot" },
      page: "https://x.ai/bot",
    },
  ],
});
