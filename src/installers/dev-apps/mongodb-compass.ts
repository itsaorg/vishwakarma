// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const mongodbCompass = defineInstaller({
  id: "mongodb-compass",
  category: "dev-apps",
  title: "MongoDB Compass",
  about: "Looks into MongoDB databases",
  kind: "app",
  parts: () => [
    {
      name: "mongodb-compass",
      commands: ["mongodb-compass"],
      paths: [
        "%LOCALAPPDATA%/MongoDBCompass/MongoDBCompass.exe",
        "/Applications/MongoDB Compass.app",
      ],
      packages: {
        winget: "MongoDB.Compass.Full",
        choco: "mongodb-compass",
        brew: "mongodb-compass",
      },
      page: "https://www.mongodb.com/try/download/compass",
    },
  ],
});
