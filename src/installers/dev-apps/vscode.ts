// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const vscode = defineInstaller({
  id: "vscode",
  category: "dev-apps",
  title: "Visual Studio Code",
  about: "The most used code editor",
  kind: "app",
  parts: () => [
    {
      name: "vscode",
      commands: ["code"],
      paths: [
        "%LOCALAPPDATA%/Programs/Microsoft VS Code/Code.exe",
        "/Applications/Visual Studio Code.app",
      ],
      packages: {
        winget: "Microsoft.VisualStudioCode",
        choco: "vscode",
        brew: "visual-studio-code",
        pacman: "code",
      },
      page: "https://code.visualstudio.com/download",
    },
  ],
});
