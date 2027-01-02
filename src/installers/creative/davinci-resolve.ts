// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const davinciResolve = defineInstaller({
  id: "davinci-resolve",
  category: "creative",
  title: "DaVinci Resolve",
  about: "Cuts and colors videos",
  kind: "app",
  parts: () => [
    {
      name: "davinci-resolve",
      paths: [
        "%ProgramFiles%/Blackmagic Design/DaVinci Resolve/Resolve.exe",
        "/Applications/DaVinci Resolve/DaVinci Resolve.app",
        "/opt/resolve/bin/resolve",
      ],
      page: "https://www.blackmagicdesign.com/products/davinciresolve",
      openPage: true,
    },
  ],
  notes: () => ["The DaVinci Resolve download has a registration form. Fill it in yourself."],
});
