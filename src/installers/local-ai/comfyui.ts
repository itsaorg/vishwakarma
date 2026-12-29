// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { ToolPart } from "../../types/index.js";

/** ComfyUI runs both the image and the video models. */
export const COMFYUI: ToolPart = {
  name: "comfyui",
  paths: ["%LOCALAPPDATA%/Programs/ComfyUI/ComfyUI.exe", "/Applications/ComfyUI.app"],
  packages: { winget: "Comfy.ComfyUI-Desktop", brew: "comfy" },
  sizeBytes: 8 * 1024 ** 3,
  page: "https://www.comfy.org/download",
};
