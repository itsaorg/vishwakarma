// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const docker = defineInstaller({
  id: "docker",
  category: "containers",
  title: "Docker",
  about: "Runs programs in containers",
  parts: () => [
    {
      name: "docker",
      commands: ["docker"],
      packages: {
        winget: "Docker.DockerCLI",
        choco: "docker-cli",
        scoop: "docker",
        brew: "docker",
        apt: "docker.io",
        dnf: "moby-engine",
        pacman: "docker",
      },
      page: "https://docs.docker.com/engine/install/",
    },
  ],
  notes: ({ cli }) =>
    cli.platform === "linux"
      ? ["Start the engine with: sudo systemctl enable --now docker"]
      : ["This is the command only. It needs an engine, for example from docker-desktop."],
});
