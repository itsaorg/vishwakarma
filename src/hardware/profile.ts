// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import path from "node:path";
import { freeBytes } from "../provisioner/disk.js";
import type { CliContext, DiskSpace, HardwareProfile, ModelStore } from "../types/index.js";
import { readGpus } from "./gpus.js";
import { modelTier } from "./tiers.js";

/** Where Ollama and Hugging Face keep models. Their variables can point to another drive. */
export function modelStores(env: NodeJS.ProcessEnv, home: string): ModelStore[] {
  const store = (id: ModelStore["id"], variable: string, fallback: string): ModelStore => {
    const folder = env[variable] ?? fallback;
    return { id, variable, folder, freeBytes: freeBytes(folder) };
  };
  return [
    store("ollama", "OLLAMA_MODELS", path.join(home, ".ollama", "models")),
    store("huggingface", "HF_HOME", path.join(home, ".cache", "huggingface")),
  ];
}

/** Free space per drive on Windows, and on the root and home folders elsewhere. */
function readDisks(platform: NodeJS.Platform, home: string): DiskSpace[] {
  const mounts =
    platform === "win32"
      ? Array.from({ length: 24 }, (_, index) => `${String.fromCharCode(67 + index)}:\\`).filter(
          (root) => existsSync(root),
        )
      : ["/", home];
  return mounts.flatMap((mount) => {
    try {
      return [{ mount, freeBytes: freeBytes(mount) }];
    } catch {
      return [];
    }
  });
}

/** Profiles the machine: CPU, RAM, GPUs, free disk, model stores and the model tier. */
export function profileHardware(context: CliContext): HardwareProfile {
  const { exec, platform, home, env, cwd } = context;
  const cores = cpus();
  const gpus = readGpus(exec, platform, cwd);
  const vram = gpus.map((gpu) => gpu.vramBytes ?? 0);
  return {
    cpu: { model: cores[0]?.model.trim() ?? "Unknown CPU", threads: cores.length },
    ramBytes: totalmem(),
    gpus,
    disks: readDisks(platform, home),
    modelStores: modelStores(env, home),
    modelTier: modelTier(vram.length > 0 ? Math.max(...vram) : null),
  };
}
