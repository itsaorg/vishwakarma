// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const dockerCompose = defineInstaller({
  id: "docker-compose",
  category: "containers",
  title: "Docker Compose",
  about: "Starts several containers together",
  parts: () => [
    {
      name: "docker-compose",
      commands: ["docker-compose"],
      probes: [["docker", "compose", "version"]],
      packages: {
        winget: "Docker.DockerCompose",
        choco: "docker-compose",
        scoop: "docker-compose",
        brew: "docker-compose",
        dnf: "docker-compose",
        pacman: "docker-compose",
      },
      // Older Debian and Ubuntu releases carry Compose v1, so apt is left out.
      release: {
        repo: "docker/compose",
        file: (platform, arch) => {
          const system = { win32: "windows", darwin: "darwin", linux: "linux" }[platform as string];
          const cpu = { x64: "x86_64", arm64: "aarch64" }[arch];
          return system && cpu
            ? `docker-compose-${system}-${cpu}${system === "windows" ? ".exe" : ""}`
            : null;
        },
        command: "docker-compose",
      },
      page: "https://docs.docker.com/compose/install/",
    },
  ],
});
