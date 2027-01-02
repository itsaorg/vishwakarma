// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const githubDesktop = defineInstaller({
  id: "github-desktop",
  category: "vcs",
  title: "GitHub Desktop",
  about: "Git with a window",
  kind: "app",
  parts: () => [
    {
      name: "github-desktop",
      paths: ["%LOCALAPPDATA%/GitHubDesktop/GitHubDesktop.exe", "/Applications/GitHub Desktop.app"],
      packages: { winget: "GitHub.GitHubDesktop", choco: "github-desktop", brew: "github" },
      page: "https://desktop.github.com/download/",
    },
  ],
});
