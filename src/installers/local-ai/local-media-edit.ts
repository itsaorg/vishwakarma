// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const localMediaEdit = defineInstaller({
  id: "local-media-edit",
  category: "local-ai",
  title: "Media editing",
  about: "Converts and edits media in the terminal",
  parts: () => [
    {
      name: "ffmpeg",
      commands: ["ffmpeg"],
      packages: {
        winget: "Gyan.FFmpeg",
        choco: "ffmpeg",
        scoop: "ffmpeg",
        brew: "ffmpeg",
        apt: "ffmpeg",
        dnf: "ffmpeg-free",
        pacman: "ffmpeg",
      },
      page: "https://ffmpeg.org/download.html",
    },
    {
      name: "kdenlive",
      commands: ["kdenlive"],
      paths: ["%ProgramFiles%/kdenlive/bin/kdenlive.exe", "/Applications/kdenlive.app"],
      packages: {
        winget: "KDE.Kdenlive",
        choco: "kdenlive",
        brew: "kdenlive",
        apt: "kdenlive",
        dnf: "kdenlive",
        pacman: "kdenlive",
      },
      page: "https://kdenlive.org/download/",
    },
    {
      name: "gimp",
      commands: ["gimp"],
      paths: ["/Applications/GIMP.app"],
      packages: {
        winget: "GIMP.GIMP.3",
        choco: "gimp",
        brew: "gimp",
        apt: "gimp",
        dnf: "gimp",
        pacman: "gimp",
      },
      sizeBytes: 2 * 1024 ** 3,
      page: "https://www.gimp.org/downloads/",
    },
  ],
});
