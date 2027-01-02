// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const kaggle = defineInstaller({
  id: "kaggle",
  category: "data",
  title: "Kaggle CLI",
  about: "Datasets and competitions of Kaggle",
  needs: ["uv"],
  parts: () => [
    {
      name: "kaggle",
      commands: ["kaggle"],
      uv: { install: ["tool", "install", "kaggle"], update: ["tool", "upgrade", "kaggle"] },
      page: "https://github.com/Kaggle/kaggle-cli",
    },
  ],
  notes: () => [
    "Create a token at https://www.kaggle.com/settings and save it yourself as ~/.kaggle/kaggle.json. vk never reads that file.",
  ],
});
