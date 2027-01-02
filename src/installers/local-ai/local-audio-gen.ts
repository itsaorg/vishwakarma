// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const localAudioGen = defineInstaller({
  id: "local-audio-gen",
  category: "local-ai",
  title: "Local speech",
  about: "Turns text into speech on this computer",
  needs: ["uv"],
  parts: () => [
    {
      name: "piper",
      commands: ["piper"],
      uv: { install: ["tool", "install", "piper-tts"], update: ["tool", "upgrade", "piper-tts"] },
      page: "https://github.com/OHF-Voice/piper1-gpl",
    },
    {
      name: "whisper.cpp",
      commands: ["whisper-cli"],
      packages: {
        choco: "whisper-cpp",
        pacman: "mingw-w64-ucrt-x86_64-whisper.cpp",
        brew: "whisper.cpp",
        dnf: "whisper-cpp",
      },
      page: "https://github.com/ggml-org/whisper.cpp/releases",
    },
  ],
});
