// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { isFromPackage } from "./is-from-package.js";
import { defineInstaller } from "../define.js";

const PACKAGE = "@itsaorg/barbarik";

export const barbarik = defineInstaller({
  id: "barbarik",
  category: "ai-agents",
  title: "Barbarik",
  about: "Decides which agent does which card",
  base: true,
  forPeople: true,
  needs: ["node"],
  parts: () => [
    {
      name: "brk",
      commands: ["brk"],
      genuine: (file) => isFromPackage(file, PACKAGE),
      npm: PACKAGE,
      page: "https://github.com/itsaorg/barbarik",
    },
  ],
  notes: () => ["Run `brk setup` next. It asks which agents you use, and signs you in."],
});
