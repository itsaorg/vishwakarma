// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const brave = defineInstaller({
  id: "brave",
  category: "browsers",
  title: "Brave",
  about: "Browser that blocks ads",
  kind: "app",
  parts: () => [
    {
      name: "brave",
      commands: ["brave-browser", "brave"],
      paths: [
        "%ProgramFiles%/BraveSoftware/Brave-Browser/Application/brave.exe",
        "/Applications/Brave Browser.app",
      ],
      packages: { winget: "Brave.Brave", choco: "brave", brew: "brave-browser" },
      page: "https://brave.com/download/",
    },
  ],
});
