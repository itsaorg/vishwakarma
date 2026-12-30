// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";

/** The folder for everything `vk` keeps, in a repo and in the home folder. */
export const VK_FOLDER = ".vishwakarma";

/** The key in `package.json` that can hold the config instead. */
export const CONFIG_KEY = "vishwakarma";

/** The folder vk 0.2 used, in a repo and in the home folder. */
export const OLD_FOLDER = ".devenv";

/** The key in `package.json` that vk 0.2 used. */
export const OLD_KEY = "devenv";

/** The config of a repo. */
export function configFile(root: string): string {
  return path.join(root, VK_FOLDER, "vk.json");
}

/** Where vk 0.2 kept the config of a repo. */
export function oldConfigFile(root: string): string {
  return path.join(root, OLD_FOLDER, "devenv.json");
}
