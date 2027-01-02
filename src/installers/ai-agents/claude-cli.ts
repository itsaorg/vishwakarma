// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const claudeCli = defineInstaller({
  id: "claude-cli",
  category: "ai-agents",
  title: "Claude Code",
  about: "Agent of Anthropic for the terminal",
  parts: () => [
    {
      name: "claude",
      commands: ["claude"],
      packages: { winget: "Anthropic.ClaudeCode", brew: "claude-code" },
      vendor: "claude",
      selfUpdate: ["claude", "update"],
      registry: "@anthropic-ai/claude-code",
      page: "https://claude.com/product/claude-code",
    },
  ],
  signIn: { login: ["claude", "auth", "login"], check: ["auth", "status"] },
});
