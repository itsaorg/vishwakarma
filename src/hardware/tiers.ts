// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { ModelTier } from "../types/index.js";

const TIERS = [24, 16, 12, 8, 4] as const;
const GIB = 1024 ** 3;

/** Maps video memory to a model tier. Cards report slightly less than their nominal size. */
export function modelTier(vramBytes: number | null): ModelTier {
  const gib = (vramBytes ?? 0) / GIB;
  return TIERS.find((tier) => gib >= tier * 0.95) ?? 0;
}

/** Tells whether a model can run on the CPU: RAM must be at least twice the model file. */
export function canRunOnCpu(ramBytes: number, modelBytes: number): boolean {
  return ramBytes >= modelBytes * 2;
}
