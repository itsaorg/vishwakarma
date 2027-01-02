// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const grokDesktop = defineInstaller({
  id: "grok-desktop",
  category: "ai-agents",
  title: "Grok",
  about: "The app of xAI",
  kind: "app",
  parts: () => [
    {
      name: "grok-desktop", // No package manager has an official app. The "Grok App" on winget is a community build.
      page: "https://grok.com/download",
    },
  ],
});
