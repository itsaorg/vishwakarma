// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";
import type { DeployProvider, DeployProviderId } from "../types/index.js";
import { cloudflareWorkers } from "./cloudflare-workers.js";
import { digitalOceanAppPlatform } from "./digitalocean-app-platform.js";

/** The deployment providers `vk` knows how to read. */
export const DEPLOY_PROVIDERS: readonly DeployProvider[] = [
  cloudflareWorkers,
  digitalOceanAppPlatform,
];

/** Finds one deployment provider by its id. */
export function getDeployProvider(id: string): DeployProvider {
  const provider = DEPLOY_PROVIDERS.find((item) => item.id === id);
  if (!provider) {
    const known = DEPLOY_PROVIDERS.map((item) => item.id).join(", ");
    throw new CliError(`Unknown deployment provider "${id}". Known ones: ${known}.`);
  }
  return provider;
}

/** Narrow helper for typed provider lookups. */
export function isDeployProviderId(id: string): id is DeployProviderId {
  return DEPLOY_PROVIDERS.some((item) => item.id === id);
}
