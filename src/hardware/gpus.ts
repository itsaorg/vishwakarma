// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Exec, Gpu } from "../types/index.js";
import { powershell } from "../util/powershell.js";

const MIB = 1024 ** 2;

/** Reads `name, MiB` lines from nvidia-smi. */
export function parseNvidia(text: string): Gpu[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const match = /^(.+),\s*(\d+)$/.exec(line.trim());
    return match?.[1] && match[2]
      ? [{ name: match[1].trim(), vramBytes: Number(match[2]) * MIB }]
      : [];
  });
}

/** Reads `name|bytes` lines. The size is empty for a GPU that shares system memory. */
export function parseWindows(text: string): Gpu[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const [name = "", bytes = ""] = line.split("|").map((part) => part.trim());
    return name ? [{ name, vramBytes: Number(bytes) || null }] : [];
  });
}

/** Reads `system_profiler SPDisplaysDataType -json`. */
export function parseMac(text: string): Gpu[] {
  const data = JSON.parse(text) as { SPDisplaysDataType?: Record<string, string | undefined>[] };
  return (data.SPDisplaysDataType ?? []).map((card) => {
    const vram = /^(\d+)\s*(GB|MB)$/.exec(card.spdisplays_vram ?? "");
    return {
      name: card.sppci_model ?? card._name ?? "Unknown GPU",
      vramBytes: vram ? Number(vram[1]) * (vram[2] === "GB" ? 1024 : 1) * MIB : null,
    };
  });
}

/** Reads display controllers from `lspci`, which gives no memory size. */
export function parseLspci(text: string): Gpu[] {
  return text.split("\n").flatMap((line) => {
    const name = /(?:VGA compatible|3D|Display) controller: (.+)$/.exec(line)?.[1];
    return name ? [{ name, vramBytes: null }] : [];
  });
}

const WINDOWS_QUERY =
  'Get-ItemProperty "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*" -ErrorAction SilentlyContinue | ' +
  'Where-Object DriverDesc | ForEach-Object { "$($_.DriverDesc)|$($_."HardwareInformation.qwMemorySize")" }';

/** Lists the GPUs the system itself reports. */
function readOtherGpus(exec: Exec, platform: NodeJS.Platform, cwd: string): Gpu[] {
  try {
    if (platform === "win32") {
      return parseWindows(powershell(exec, WINDOWS_QUERY, cwd));
    }
    const [command, args, parse]: [string, string[], (text: string) => Gpu[]] =
      platform === "darwin"
        ? ["system_profiler", ["SPDisplaysDataType", "-json"], parseMac]
        : ["lspci", [], parseLspci];
    const result = exec(command, args, cwd);
    return result.code === 0 ? parse(result.stdout) : [];
  } catch {
    return [];
  }
}

/** Lists the GPUs. An empty list means none could be read, never an error. */
export function readGpus(exec: Exec, platform: NodeJS.Platform, cwd: string): Gpu[] {
  const nvidia = exec(
    "nvidia-smi",
    ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
    cwd,
  );
  const cards = nvidia.code === 0 ? parseNvidia(nvidia.stdout) : [];
  const others = readOtherGpus(exec, platform, cwd);
  // nvidia-smi gives the exact size, so its cards win over the generic list.
  return cards.length > 0
    ? [...cards, ...others.filter((gpu) => !/nvidia/i.test(gpu.name))]
    : others;
}
