// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { COMFYUI } from "./comfyui.js";
import { defineInstaller } from "../define.js";

export const localVideoGen = defineInstaller({
  id: "local-video-gen",
  category: "local-ai",
  title: "Local video generation",
  about: "Makes videos on this computer",
  minTier: 12,
  parts: () => [COMFYUI],
  notes: () => ["ComfyUI comes without models. Pick a video model inside the app."],
});
