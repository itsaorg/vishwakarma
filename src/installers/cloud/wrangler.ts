// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const wrangler = defineInstaller({
  id: "wrangler",
  category: "cloud",
  title: "Wrangler",
  about: "Cloudflare Workers and Pages in the terminal",
  onRequest: true,
  needs: ["node"],
  parts: () => [
    {
      name: "wrangler",
      commands: ["wrangler"],
      npm: "wrangler",
      page: "https://developers.cloudflare.com/workers/wrangler/",
    },
  ],
  signIn: { login: ["wrangler", "login"], check: ["whoami", "--json"] },
  notes: () => ["Sign in with: vk machine signin wrangler"],
});
