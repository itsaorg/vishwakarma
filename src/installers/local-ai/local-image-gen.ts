// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { COMFYUI } from "./comfyui.js";
import { defineInstaller } from "../define.js";

export const localImageGen = defineInstaller({
  id: "local-image-gen",
  category: "local-ai",
  title: "Local image generation",
  about: "Makes pictures on this computer",
  parts: () => [COMFYUI],
  notes: ({ modelTier }) => [
    modelTier >= 8
      ? "SDXL-Turbo and Stable Diffusion 1.5 both fit this machine."
      : `Use Stable Diffusion 1.5, and start ComfyUI with ${modelTier === 0 ? "--cpu" : "--lowvram"}.`,
    "ComfyUI comes without models. Pick one inside the app and check its licence.",
  ],
});
