// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const gitFlow = defineInstaller({
  id: "git-flow",
  category: "vcs",
  title: "Git Flow",
  about: "Branches by a fixed plan",
  base: true,
  needs: ["git"],
  parts: () => [
    {
      name: "git-flow",
      probes: [["git", "flow", "version"]],
      // Homebrew dropped the AVH edition. git-flow-next is its successor there.
      packages: { choco: "gitflow-avh", apt: "git-flow", brew: "git-flow-next" },
      page: "https://github.com/petervanderdoes/gitflow-avh/wiki/Installation",
    },
  ],
});
