// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { isXaiGrok } from "./is-xai-grok.js";
import { defineInstaller } from "../define.js";

export const grokBuild = defineInstaller({
  id: "grok-build",
  category: "ai-agents",
  title: "Grok Build CLI",
  about: "Agent of xAI for the terminal",
  parts: () => [
    {
      name: "grok",
      commands: ["grok"],
      genuine: isXaiGrok,
      packages: { winget: "xAI.GrokBuild", brew: "grok-build" },
      vendor: "grok",
      selfUpdate: ["grok", "update"],
      page: "https://grok.com/product/build",
    },
  ],
  signIn: { login: ["grok", "login"], genuine: isXaiGrok },
  notes: () => ["Grok Build is optional and needs a paid xAI or X plan."],
});
