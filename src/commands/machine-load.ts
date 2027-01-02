// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readMachineLoad } from "../hardware/load.js";
import type { CliContext, CommandResult, GpuLoad } from "../types/index.js";

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const formatBytes = (bytes: number): string =>
  bytes >= GIB ? `${(bytes / GIB).toFixed(1)} GB` : `${String(Math.round(bytes / MIB))} MB`;

const formatGpu = (gpu: GpuLoad): string => {
  const parts: string[] = [];
  if (gpu.utilizationPercent !== null) {
    parts.push(`${String(gpu.utilizationPercent)}%`);
  }
  if (gpu.memoryUsedBytes !== null && gpu.memoryTotalBytes !== null) {
    parts.push(`${formatBytes(gpu.memoryUsedBytes)} / ${formatBytes(gpu.memoryTotalBytes)}`);
  } else if (gpu.memoryUsedBytes !== null) {
    parts.push(`${formatBytes(gpu.memoryUsedBytes)} used`);
  } else if (gpu.memoryTotalBytes !== null) {
    parts.push(`${formatBytes(gpu.memoryTotalBytes)} total`);
  }
  if (gpu.temperatureC !== null) {
    parts.push(`${String(gpu.temperatureC)}°C`);
  }
  if (gpu.source) {
    parts.push(`[${gpu.source}]`);
  }
  const missing = Object.entries(gpu.reasons)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .map(([key, reason]) => `${key}: ${reason}`);
  const suffix = missing.length > 0 ? ` (${missing.join("; ")})` : "";
  const body = parts.length > 0 ? `  ${parts.join("  ")}` : "";
  return `GPU      ${gpu.name}${body}${suffix}`;
};

/** `vk machine load`: shows live CPU, memory and graphics card load. */
export async function machineLoad(context: CliContext): Promise<CommandResult> {
  const load = await readMachineLoad(context);
  const cpuLine =
    load.cpu.percent === null
      ? `CPU      (${load.cpu.reason ?? "unavailable"})`
      : `CPU      ${String(load.cpu.percent)}% (${String(load.cpu.threads)} threads)`;
  const memoryLine =
    load.memory.percent === null
      ? `RAM      (${load.memory.reason ?? "unavailable"})`
      : `RAM      ${formatBytes(load.memory.usedBytes)} / ${formatBytes(load.memory.totalBytes)} (${String(load.memory.percent)}%)`;
  const gpuLines =
    load.gpus.length > 0
      ? load.gpus.map(formatGpu)
      : [`GPU      (${load.gpuReason ?? "No graphics card load could be read."})`];
  return {
    data: { load },
    text: [cpuLine, memoryLine, ...gpuLines],
  };
}
