// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const dockerDesktop = defineInstaller({
  id: "docker-desktop",
  category: "containers",
  title: "Docker Desktop",
  about: "Containers with a window",
  kind: "app",
  parts: () => [
    {
      name: "docker-desktop",
      paths: [
        "%ProgramFiles%/Docker/Docker/Docker Desktop.exe",
        "/Applications/Docker.app",
        "/opt/docker-desktop",
      ],
      packages: { winget: "Docker.DockerDesktop", choco: "docker-desktop", brew: "docker-desktop" },
      sizeBytes: 4 * 1024 ** 3,
      page: "https://docs.docker.com/desktop/",
    },
  ],
  notes: ({ cli }) => [
    "Docker Desktop needs a paid plan in larger companies. Read https://docs.docker.com/subscription/desktop-license/ first.",
    ...(cli.platform === "win32" ? ["Windows asks for admin rights to install it."] : []),
  ],
});
