// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const blender = defineInstaller({
  id: "blender",
  category: "creative",
  title: "Blender",
  about: "3D models, animation and video",
  kind: "app",
  parts: () => [
    {
      name: "blender",
      commands: ["blender"],
      paths: ["/Applications/Blender.app"],
      packages: {
        winget: "BlenderFoundation.Blender",
        choco: "blender",
        brew: "blender",
        apt: "blender",
        dnf: "blender",
        pacman: "blender",
      },
      sizeBytes: 2 * 1024 ** 3,
      page: "https://www.blender.org/download/",
    },
  ],
});
