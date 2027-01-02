// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const postman = defineInstaller({
  id: "postman",
  category: "dev-apps",
  title: "Postman",
  about: "Tests APIs",
  kind: "app",
  parts: () => [
    {
      name: "postman",
      commands: ["postman"],
      paths: ["%LOCALAPPDATA%/Postman/Postman.exe", "/Applications/Postman.app"],
      packages: { winget: "Postman.Postman", choco: "postman", brew: "postman" },
      page: "https://www.postman.com/downloads/",
    },
  ],
});
