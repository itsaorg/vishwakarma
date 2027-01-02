// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { isFromPackage } from "../ai-agents/is-from-package.js";
import { defineInstaller } from "../define.js";

const PACKAGE = "@itsaorg/vishwakarma";

export const vishwakarma = defineInstaller({
  id: "vishwakarma",
  category: "vcs",
  title: "Vishwakarma",
  about: "This tool itself",
  // A repo that pins its own copy does not need a global one.
  onRequest: true,
  needs: ["node"],
  parts: () => [
    {
      name: "vk",
      commands: ["vk"],
      genuine: (file) => isFromPackage(file, PACKAGE),
      npm: PACKAGE,
      page: "https://github.com/itsaorg/vishwakarma",
    },
  ],
});
