// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cpus, freemem, totalmem, type CpuInfo } from "node:os";
import path from "node:path";
import type { CliContext, Exec, GpuLoad, MachineLoad } from "../types/index.js";
import { powershell } from "../util/powershell.js";
import { readGpus } from "./gpus.js";

const MIB = 1024 ** 2;
const CPU_SAMPLE_MS = 250;
const NVIDIA_QUERY = "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu";
const WINDOWS_GPU_QUERY =
  '$dx = Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\DirectX" -ErrorAction SilentlyContinue; ' +
  "$lastSeen = if ($dx -and $null -ne $dx.LastSeen) { [string]$dx.LastSeen } else { $null }; " +
  '$adapters = @(Get-ChildItem "HKLM:\\SOFTWARE\\Microsoft\\DirectX" -ErrorAction SilentlyContinue | ' +
  "ForEach-Object { $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue; " +
  "if ($p -and $p.Description -and $null -ne $p.AdapterLuid) { " +
  "@{ Description = [string]$p.Description; AdapterLuid = [string]$p.AdapterLuid; " +
  "LastSeen = if ($null -ne $p.LastSeen) { [string]$p.LastSeen } else { $null } } } }); " +
  "$engines = @(try { Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop | " +
  "ForEach-Object { @{ Name = $_.Name; UtilizationPercentage = $_.UtilizationPercentage } } } catch {}); " +
  "$memory = @(try { Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory -ErrorAction Stop | " +
  "ForEach-Object { @{ Name = $_.Name; DedicatedUsage = $_.DedicatedUsage; SharedUsage = $_.SharedUsage } } } catch {}); " +
  "@{ engines = $engines; memory = $memory; lastSeen = $lastSeen; adapters = $adapters } | ConvertTo-Json -Depth 4 -Compress";
const LUID_SHIFT = 1n << 32n;
const SOFTWARE_ADAPTER_NAME = "microsoft basic render driver";
const WINDOWS_TEMP_REASON = "Windows GPU counters do not report temperature.";
const WINDOWS_NO_NAME_REASON =
  "Windows did not report an adapter name for this LUID, so memory and temperature could not be matched.";
const WINDOWS_SHARED_MEMORY_REASON = "This GPU shares system memory.";
const WINDOWS_TOTAL_MEMORY_REASON =
  "Windows GPU adapter memory counters do not report total dedicated memory.";
const WINDOWS_NO_DEDICATED_MEMORY_REASON = "This GPU reports no dedicated memory usage.";
const WINDOWS_NO_ADAPTER_MEMORY_REASON =
  "Windows GPU adapter memory counters did not report this adapter.";

interface WindowsGpuSnapshot {
  adapters: { luid: string; utilizationPercent: number }[];
  memory: Map<string, { dedicatedUsage: number | null; sharedUsage: number | null }>;
  names: Map<bigint, string>;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
const clampPercent = (value: number): number => round1(Math.min(100, Math.max(0, value)));

/** Parses a numeric field, returning null for empty or N/A placeholders. */
function parseNumber(raw: string | undefined): number | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || /^\[?(?:n\/a|not supported|err!?)\]?$/i.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** Reads a small text file, returning null when it does not exist or cannot be read. */
function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
}

/** First non-empty line of stderr, or a fallback message. */
function firstErrorLine(stderr: string, fallback: string): string {
  const line = stderr
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find(Boolean);
  return line ?? fallback;
}

/** Builds a GPU entry where no load values could be read. */
function unreadableGpu(name: string, reason: string): GpuLoad {
  return {
    name,
    utilizationPercent: null,
    memoryUsedBytes: null,
    memoryTotalBytes: null,
    temperatureC: null,
    source: null,
    reasons: {
      utilization: reason,
      memory: reason,
      temperature: reason,
    },
  };
}

/** Parses `name, utilization.gpu, memory.used, memory.total, temperature.gpu` from nvidia-smi. */
export function parseNvidiaLoad(text: string): GpuLoad[] {
  return text.split(/\r?\n/).flatMap((raw) => {
    const line = raw.trim();
    if (!line) {
      return [];
    }
    const parts = line.split(",");
    if (parts.length < 5) {
      return [];
    }
    const tempRaw = parts.pop();
    const totalRaw = parts.pop();
    const usedRaw = parts.pop();
    const utilRaw = parts.pop();
    const name = parts.join(",").trim();
    if (!name) {
      return [];
    }
    const util = parseNumber(utilRaw);
    const usedMib = parseNumber(usedRaw);
    const totalMib = parseNumber(totalRaw);
    const temp = parseNumber(tempRaw);
    const reasons: GpuLoad["reasons"] = {};
    if (util === null) {
      reasons.utilization = "nvidia-smi did not report utilization for this GPU.";
    }
    if (usedMib === null || totalMib === null) {
      reasons.memory = "nvidia-smi did not report memory usage for this GPU.";
    }
    if (temp === null) {
      reasons.temperature = "nvidia-smi did not report temperature for this GPU.";
    }
    return [
      {
        name,
        utilizationPercent: util === null ? null : clampPercent(util),
        memoryUsedBytes: usedMib === null ? null : Math.round(usedMib * MIB),
        memoryTotalBytes: totalMib === null ? null : Math.round(totalMib * MIB),
        temperatureC: temp === null ? null : round1(temp),
        source: "nvidia-smi",
        reasons,
      },
    ];
  });
}

/** Runs nvidia-smi and returns parsed GPU loads plus a reason when unavailable. */
function readNvidiaLoad(exec: Exec, cwd: string): { gpus: GpuLoad[]; reason: string | null } {
  const result = exec("nvidia-smi", [NVIDIA_QUERY, "--format=csv,noheader,nounits"], cwd);
  if (result.code === null) {
    return { gpus: [], reason: "nvidia-smi is not installed." };
  }
  if (result.code !== 0) {
    return {
      gpus: [],
      reason: firstErrorLine(result.stderr, `nvidia-smi exited with code ${String(result.code)}.`),
    };
  }
  const gpus = parseNvidiaLoad(result.stdout);
  return gpus.length > 0
    ? { gpus, reason: null }
    : { gpus: [], reason: "nvidia-smi returned no GPU rows." };
}

const toArray = (value: unknown): unknown[] =>
  value === null || value === undefined ? [] : Array.isArray(value) ? value : [value];

const normalizeGpuName = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

const isSoftwareAdapter = (name: string): boolean =>
  normalizeGpuName(name) === SOFTWARE_ADAPTER_NAME;

/** Parses a non-negative finite number field from JSON. */
function parseOptionalBytes(raw: unknown): number | null {
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? parseNumber(raw) : null;
  return value !== null && Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

/** Parses an integer LUID (decimal or hex string, or number) as an unsigned 64-bit bigint. */
function parseBigIntValue(raw: unknown): bigint | null {
  let value: bigint | null = null;
  if (typeof raw === "number") {
    value = Number.isSafeInteger(raw) ? BigInt(raw) : null;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^(?:0x[0-9a-f]+|-?\d+)$/i.test(trimmed)) {
      value = BigInt(trimmed);
    }
  }
  return value === null ? null : BigInt.asUintN(64, value);
}

/** Computes `HIGH * 2^32 + LOW` from a counter `luid_0xHIGH_0xLOW` identifier. */
function luidValue(luid: string): bigint | null {
  const match = /luid_0x([0-9a-f]+)_0x([0-9a-f]+)/i.exec(luid);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  return BigInt(`0x${match[1]}`) * LUID_SHIFT + BigInt(`0x${match[2]}`);
}

/** Normalizes a registry `LastSeen` Int64 value to a string so precision is never lost. */
function normalizeLastSeen(raw: unknown): string | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed || null;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  return null;
}

/** Computes Task Manager style utilization per LUID from GPU engine counter rows. */
function parseWindowsEngineRows(rows: unknown[]): { luid: string; utilizationPercent: number }[] {
  const byLuid = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const { Name, UtilizationPercentage } = row as {
      Name?: unknown;
      UtilizationPercentage?: unknown;
    };
    if (typeof Name !== "string") {
      continue;
    }
    const value =
      typeof UtilizationPercentage === "number"
        ? UtilizationPercentage
        : typeof UtilizationPercentage === "string"
          ? parseNumber(UtilizationPercentage)
          : null;
    if (value === null || !Number.isFinite(value)) {
      continue;
    }
    const match = /(luid_0x[0-9a-f]+_0x[0-9a-f]+_phys_\d+).*_engtype_([^_]+)/i.exec(Name);
    const luid = match?.[1]?.toLowerCase();
    const engType = match?.[2]?.toLowerCase();
    if (!luid || !engType) {
      continue;
    }
    const engines = byLuid.get(luid) ?? new Map<string, number>();
    engines.set(engType, (engines.get(engType) ?? 0) + value);
    byLuid.set(luid, engines);
  }
  return [...byLuid.entries()].map(([luid, engines]) => ({
    luid,
    utilizationPercent: clampPercent(Math.max(...engines.values())),
  }));
}

/** Parses Windows GPU Engine counter JSON and computes Task Manager style utilization per LUID. */
export function parseWindowsGpuCounters(
  text: string,
): { luid: string; utilizationPercent: number }[] {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }
  const parsed: unknown = JSON.parse(trimmed);
  return parseWindowsEngineRows(toArray(parsed));
}

/** Parses `GPUAdapterMemory` counter rows keyed by lowercased LUID. */
function parseWindowsGpuMemory(raw: unknown): WindowsGpuSnapshot["memory"] {
  const byLuid: WindowsGpuSnapshot["memory"] = new Map();
  for (const row of toArray(raw)) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const { Name, DedicatedUsage, SharedUsage } = row as {
      Name?: unknown;
      DedicatedUsage?: unknown;
      SharedUsage?: unknown;
    };
    if (typeof Name !== "string") {
      continue;
    }
    const match = /(luid_0x[0-9a-f]+_0x[0-9a-f]+_phys_\d+)/i.exec(Name);
    const luid = match?.[1]?.toLowerCase();
    if (!luid) {
      continue;
    }
    byLuid.set(luid, {
      dedicatedUsage: parseOptionalBytes(DedicatedUsage),
      sharedUsage: parseOptionalBytes(SharedUsage),
    });
  }
  return byLuid;
}

/** Maps numeric `AdapterLuid` values to `Description` for DirectX keys matching parent `LastSeen`. */
function parseWindowsAdapterNames(raw: unknown, parentLastSeenRaw: unknown): Map<bigint, string> {
  const parentLastSeen = normalizeLastSeen(parentLastSeenRaw);
  const byLuid = new Map<bigint, string>();
  if (parentLastSeen === null) {
    return byLuid;
  }
  for (const row of toArray(raw)) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const { Description, AdapterLuid, LastSeen } = row as {
      Description?: unknown;
      AdapterLuid?: unknown;
      LastSeen?: unknown;
    };
    if (typeof Description !== "string") {
      continue;
    }
    const name = Description.trim();
    if (!name || normalizeLastSeen(LastSeen) !== parentLastSeen) {
      continue;
    }
    const luid = parseBigIntValue(AdapterLuid);
    if (luid === null) {
      continue;
    }
    byLuid.set(luid, name);
  }
  return byLuid;
}

/** Parses combined Windows GPU engine, adapter memory, and DirectX name JSON. */
export function parseWindowsGpuSnapshot(text: string): WindowsGpuSnapshot {
  const trimmed = text.trim();
  if (!trimmed) {
    return { adapters: [], memory: new Map(), names: new Map() };
  }
  const parsed: unknown = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { adapters: [], memory: new Map(), names: new Map() };
  }
  const { engines, memory, lastSeen, adapters } = parsed as {
    engines?: unknown;
    memory?: unknown;
    lastSeen?: unknown;
    adapters?: unknown;
  };
  return {
    adapters: parseWindowsEngineRows(toArray(engines)),
    memory: parseWindowsGpuMemory(memory),
    names: parseWindowsAdapterNames(adapters, lastSeen),
  };
}

/** Reads Windows GPU engine counters, adapter memory, and DirectX names in one PowerShell call. */
function readWindowsSnapshot(
  exec: Exec,
  cwd: string,
): WindowsGpuSnapshot & { reason: string | null } {
  try {
    const output = powershell(exec, WINDOWS_GPU_QUERY, cwd);
    const snapshot = parseWindowsGpuSnapshot(output);
    return snapshot.adapters.length > 0
      ? { ...snapshot, reason: null }
      : {
          ...snapshot,
          reason: "Windows GPU counters returned no GPU engine samples.",
        };
  } catch {
    return {
      adapters: [],
      memory: new Map(),
      names: new Map(),
      reason: "Windows GPU counters could not be read.",
    };
  }
}

/** Builds memory fields and reason for a non-NVIDIA Windows adapter from `GPUAdapterMemory`. */
function windowsAdapterMemoryFields(
  memory: { dedicatedUsage: number | null; sharedUsage: number | null } | undefined,
): Pick<GpuLoad, "memoryUsedBytes" | "memoryTotalBytes"> & { reason: string } {
  if (!memory) {
    return {
      memoryUsedBytes: null,
      memoryTotalBytes: null,
      reason: WINDOWS_NO_ADAPTER_MEMORY_REASON,
    };
  }
  if (memory.dedicatedUsage !== null && memory.dedicatedUsage > 0) {
    return {
      memoryUsedBytes: memory.dedicatedUsage,
      memoryTotalBytes: null,
      reason: WINDOWS_TOTAL_MEMORY_REASON,
    };
  }
  if (memory.dedicatedUsage === 0 && memory.sharedUsage !== null && memory.sharedUsage > 0) {
    return {
      memoryUsedBytes: null,
      memoryTotalBytes: null,
      reason: WINDOWS_SHARED_MEMORY_REASON,
    };
  }
  return {
    memoryUsedBytes: null,
    memoryTotalBytes: null,
    reason: WINDOWS_NO_DEDICATED_MEMORY_REASON,
  };
}

/** Reads GPU load on Windows using system GPU counters, DirectX names, and nvidia-smi. */
function readWindowsGpuLoad(
  exec: Exec,
  cwd: string,
): { gpus: GpuLoad[]; gpuReason: string | null } {
  const snapshot = readWindowsSnapshot(exec, cwd);
  const nvidia = readNvidiaLoad(exec, cwd);

  const namedAdapters = snapshot.adapters.flatMap((adapter) => {
    const id = luidValue(adapter.luid);
    const name = id === null ? null : (snapshot.names.get(id) ?? null);
    if (name !== null && isSoftwareAdapter(name)) {
      return [];
    }
    return [
      {
        ...adapter,
        name,
        memory: snapshot.memory.get(adapter.luid),
      },
    ];
  });

  if (namedAdapters.length === 1 && namedAdapters[0]?.name === null) {
    const adapter = namedAdapters[0];
    const known = readGpus(exec, "win32", cwd);
    const card = known.length === 1 ? known[0] : undefined;
    if (card) {
      const nv = nvidia.gpus.length === 1 ? nvidia.gpus[0] : undefined;
      if (nv) {
        const reasons: GpuLoad["reasons"] = {};
        if (nv.memoryUsedBytes === null || nv.memoryTotalBytes === null) {
          reasons.memory = nv.reasons.memory ?? "nvidia-smi did not report memory usage.";
        }
        if (nv.temperatureC === null) {
          reasons.temperature = nv.reasons.temperature ?? "nvidia-smi did not report temperature.";
        }
        return {
          gpus: [
            {
              name: nv.name,
              utilizationPercent: adapter.utilizationPercent,
              memoryUsedBytes: nv.memoryUsedBytes,
              memoryTotalBytes: nv.memoryTotalBytes,
              temperatureC: nv.temperatureC,
              source: "windows-counters+nvidia-smi",
              reasons,
            },
          ],
          gpuReason: null,
        };
      }
      const mem = windowsAdapterMemoryFields(adapter.memory);
      return {
        gpus: [
          {
            name: card.name,
            utilizationPercent: adapter.utilizationPercent,
            memoryUsedBytes: mem.memoryUsedBytes,
            memoryTotalBytes: mem.memoryTotalBytes,
            temperatureC: null,
            source: "windows-counters",
            reasons: {
              memory: mem.reason,
              temperature: WINDOWS_TEMP_REASON,
            },
          },
        ],
        gpuReason: null,
      };
    }
  }

  if (namedAdapters.length > 0) {
    const counterCounts = new Map<string, number>();
    for (const adapter of namedAdapters) {
      if (adapter.name !== null) {
        const key = normalizeGpuName(adapter.name);
        counterCounts.set(key, (counterCounts.get(key) ?? 0) + 1);
      }
    }
    const nvidiaCounts = new Map<string, number>();
    const nvidiaByKey = new Map<string, { gpu: GpuLoad; index: number }[]>();
    nvidia.gpus.forEach((gpu, index) => {
      const key = normalizeGpuName(gpu.name);
      nvidiaCounts.set(key, (nvidiaCounts.get(key) ?? 0) + 1);
      const list = nvidiaByKey.get(key) ?? [];
      list.push({ gpu, index });
      nvidiaByKey.set(key, list);
    });

    const matchedNvidia = new Set<number>();
    const result: GpuLoad[] = [];
    for (const adapter of namedAdapters) {
      if (adapter.name === null) {
        result.push({
          name: `GPU (${adapter.luid})`,
          utilizationPercent: adapter.utilizationPercent,
          memoryUsedBytes: null,
          memoryTotalBytes: null,
          temperatureC: null,
          source: "windows-counters",
          reasons: {
            memory: WINDOWS_NO_NAME_REASON,
            temperature: WINDOWS_NO_NAME_REASON,
          },
        });
        continue;
      }

      const key = normalizeGpuName(adapter.name);
      const nvCount = nvidiaCounts.get(key) ?? 0;
      const counterCount = counterCounts.get(key) ?? 0;
      if (nvCount === 1 && counterCount === 1) {
        const match = nvidiaByKey.get(key)?.[0];
        if (match) {
          matchedNvidia.add(match.index);
          const nv = match.gpu;
          const reasons: GpuLoad["reasons"] = {};
          if (nv.memoryUsedBytes === null || nv.memoryTotalBytes === null) {
            reasons.memory = nv.reasons.memory ?? "nvidia-smi did not report memory usage.";
          }
          if (nv.temperatureC === null) {
            reasons.temperature =
              nv.reasons.temperature ?? "nvidia-smi did not report temperature.";
          }
          result.push({
            name: nv.name,
            utilizationPercent: adapter.utilizationPercent,
            memoryUsedBytes: nv.memoryUsedBytes,
            memoryTotalBytes: nv.memoryTotalBytes,
            temperatureC: nv.temperatureC,
            source: "windows-counters+nvidia-smi",
            reasons,
          });
          continue;
        }
      }

      if (nvCount > 0) {
        const duplicateReason = `Multiple graphics cards share the name "${adapter.name}", so nvidia-smi values could not be matched.`;
        result.push({
          name: adapter.name,
          utilizationPercent: adapter.utilizationPercent,
          memoryUsedBytes: null,
          memoryTotalBytes: null,
          temperatureC: null,
          source: "windows-counters",
          reasons: { memory: duplicateReason, temperature: duplicateReason },
        });
        continue;
      }

      const mem = windowsAdapterMemoryFields(adapter.memory);
      result.push({
        name: adapter.name,
        utilizationPercent: adapter.utilizationPercent,
        memoryUsedBytes: mem.memoryUsedBytes,
        memoryTotalBytes: mem.memoryTotalBytes,
        temperatureC: null,
        source: "windows-counters",
        reasons: {
          memory: mem.reason,
          temperature: WINDOWS_TEMP_REASON,
        },
      });
    }

    const unmatchedNvidia = nvidia.gpus.filter((_, index) => !matchedNvidia.has(index));
    return { gpus: [...result, ...unmatchedNvidia], gpuReason: null };
  }

  const known = readGpus(exec, "win32", cwd);
  if (nvidia.gpus.length > 0) {
    const others = known
      .filter((gpu) => !/nvidia/i.test(gpu.name))
      .map((gpu) =>
        unreadableGpu(gpu.name, snapshot.reason ?? "Windows GPU counters could not be read."),
      );
    return { gpus: [...nvidia.gpus, ...others], gpuReason: null };
  }

  const combinedReason = [snapshot.reason, nvidia.reason].filter(Boolean).join(" ");
  if (known.length > 0) {
    return {
      gpus: known.map((gpu) =>
        unreadableGpu(gpu.name, combinedReason || "GPU load could not be read."),
      ),
      gpuReason: null,
    };
  }
  return {
    gpus: [],
    gpuReason: combinedReason || "No graphics card or load source was found.",
  };
}

/** Reads AMD `gpu_busy_percent` (plus optional VRAM and hwmon temperature) from Linux sysfs. */
export function readAmdSysfs(drmRoot = "/sys/class/drm"): {
  gpus: GpuLoad[];
  reason: string | null;
} {
  if (!existsSync(drmRoot)) {
    return { gpus: [], reason: `${drmRoot} is not available.` };
  }
  let entries: string[];
  try {
    entries = readdirSync(drmRoot);
  } catch {
    return { gpus: [], reason: `Could not read ${drmRoot}.` };
  }
  const cards = entries
    .filter((entry) => /^card\d+$/.test(entry))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));

  const gpus: GpuLoad[] = [];
  for (const card of cards) {
    const deviceDir = path.join(drmRoot, card, "device");
    const busyPath = path.join(deviceDir, "gpu_busy_percent");
    if (!existsSync(busyPath)) {
      continue;
    }
    const name = readText(path.join(deviceDir, "product_name")) || `AMD GPU (${card})`;
    const busy = parseNumber(readText(busyPath) ?? undefined);
    const vramUsed = parseNumber(readText(path.join(deviceDir, "mem_info_vram_used")) ?? undefined);
    const vramTotal = parseNumber(
      readText(path.join(deviceDir, "mem_info_vram_total")) ?? undefined,
    );

    let temp: number | null = null;
    const hwmonDir = path.join(deviceDir, "hwmon");
    if (existsSync(hwmonDir)) {
      try {
        for (const hwmon of readdirSync(hwmonDir).sort()) {
          const milliC = parseNumber(
            readText(path.join(hwmonDir, hwmon, "temp1_input")) ?? undefined,
          );
          if (milliC !== null) {
            temp = round1(milliC / 1000);
            break;
          }
        }
      } catch {
        temp = null;
      }
    }

    const reasons: GpuLoad["reasons"] = {};
    if (busy === null) {
      reasons.utilization = `Could not parse gpu_busy_percent for ${card}.`;
    }
    if (vramUsed === null || vramTotal === null) {
      reasons.memory = "VRAM usage files were not available in sysfs.";
    }
    if (temp === null) {
      reasons.temperature = "Temperature sensor was not available in sysfs.";
    }
    gpus.push({
      name,
      utilizationPercent: busy === null ? null : clampPercent(busy),
      memoryUsedBytes: vramUsed === null ? null : Math.round(vramUsed),
      memoryTotalBytes: vramTotal === null ? null : Math.round(vramTotal),
      temperatureC: temp,
      source: "amdgpu-sysfs",
      reasons,
    });
  }
  return gpus.length > 0
    ? { gpus, reason: null }
    : { gpus: [], reason: `No AMD gpu_busy_percent found under ${drmRoot}.` };
}

/** Reads GPU load on Linux using nvidia-smi and AMD sysfs `gpu_busy_percent`. */
function readLinuxGpuLoad(
  exec: Exec,
  cwd: string,
  drmRoot = "/sys/class/drm",
): { gpus: GpuLoad[]; gpuReason: string | null } {
  const nvidia = readNvidiaLoad(exec, cwd);
  const amd = readAmdSysfs(drmRoot);
  const found = [...nvidia.gpus, ...amd.gpus];
  if (found.length > 0) {
    return { gpus: found, gpuReason: null };
  }
  const combinedReason = [nvidia.reason, amd.reason].filter(Boolean).join(" ");
  const known = readGpus(exec, "linux", cwd);
  if (known.length > 0) {
    return {
      gpus: known.map((gpu) =>
        unreadableGpu(gpu.name, combinedReason || "GPU load could not be read."),
      ),
      gpuReason: null,
    };
  }
  return {
    gpus: [],
    gpuReason: combinedReason || "No supported Linux GPU load source was found.",
  };
}

/** Extracts a numeric value for a quoted key from an ioreg PerformanceStatistics dictionary. */
function readIoregNumber(stats: string, keys: string[]): number | null {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`"${escaped}"\\s*=\\s*(-?\\d+(?:\\.\\d+)?)`).exec(stats);
    const value = parseNumber(match?.[1]);
    if (value !== null) {
      return value;
    }
  }
  return null;
}

/** Parses `ioreg -r -d 1 -w 0 -c IOAccelerator` output on macOS. */
export function parseMacIoreg(text: string): GpuLoad[] {
  return text
    .split(/^\+-o /m)
    .slice(1)
    .flatMap((block) => {
      const modelMatch = /"model"\s*=\s*"([^"]+)"/.exec(block);
      const headerMatch = /^([^\s<]+)/.exec(block);
      const name = modelMatch?.[1]?.trim() || headerMatch?.[1]?.trim() || "Unknown GPU";
      const statsMatch = /"PerformanceStatistics"\s*=\s*\{([^}]*)\}/.exec(block);
      if (!statsMatch?.[1]) {
        return [
          {
            ...unreadableGpu(name, "ioreg did not include PerformanceStatistics."),
            source: "ioreg",
          },
        ];
      }
      const stats = statsMatch[1];
      const util = readIoregNumber(stats, ["Device Utilization %", "GPU Activity(%)"]);
      const memUsed = readIoregNumber(stats, ["vramUsedBytes", "In use system memory"]);
      const memTotal = readIoregNumber(stats, ["vramTotalBytes"]);
      const temp = readIoregNumber(stats, ["Temperature(C)"]);
      const reasons: GpuLoad["reasons"] = {};
      if (util === null) {
        reasons.utilization = "ioreg did not report GPU utilization percentage.";
      }
      if (memUsed === null && memTotal === null) {
        reasons.memory = "ioreg did not report GPU memory usage.";
      } else if (memUsed === null) {
        reasons.memory = "ioreg did not report used GPU memory.";
      } else if (memTotal === null) {
        reasons.memory = "ioreg did not report total GPU memory.";
      }
      if (temp === null) {
        reasons.temperature = "ioreg did not report GPU temperature.";
      }
      return [
        {
          name,
          utilizationPercent: util === null ? null : clampPercent(util),
          memoryUsedBytes: memUsed === null ? null : Math.round(memUsed),
          memoryTotalBytes: memTotal === null ? null : Math.round(memTotal),
          temperatureC: temp === null ? null : round1(temp),
          source: "ioreg",
          reasons,
        },
      ];
    });
}

/** Reads GPU load on macOS using `ioreg`. */
function readMacGpuLoad(exec: Exec, cwd: string): { gpus: GpuLoad[]; gpuReason: string | null } {
  const result = exec("ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"], cwd);
  const reason =
    result.code === null
      ? "ioreg is not installed."
      : result.code !== 0
        ? firstErrorLine(result.stderr, `ioreg exited with code ${String(result.code)}.`)
        : null;
  if (reason === null) {
    const gpus = parseMacIoreg(result.stdout);
    if (gpus.length > 0) {
      return { gpus, gpuReason: null };
    }
  }
  const fallbackReason = reason ?? "ioreg returned no IOAccelerator entries.";
  const known = readGpus(exec, "darwin", cwd);
  if (known.length > 0) {
    return {
      gpus: known.map((gpu) => ({
        ...unreadableGpu(gpu.name, fallbackReason),
        source: "ioreg",
      })),
      gpuReason: null,
    };
  }
  return { gpus: [], gpuReason: fallbackReason };
}

/** Sums CPU ticks across all cores. */
function cpuTotals(sample: CpuInfo[]): { idle: number; total: number } {
  let idle = 0;
  let total = 0;
  for (const core of sample) {
    const { user, nice, sys, irq, idle: coreIdle } = core.times;
    idle += coreIdle;
    total += user + nice + sys + irq + coreIdle;
  }
  return { idle, total };
}

/** Measures current CPU utilization from two `cpus()` snapshots. */
export async function readCpuLoad(
  sleep: (ms: number) => Promise<void>,
  sampleCpus: () => CpuInfo[] = cpus,
  sampleMs = CPU_SAMPLE_MS,
): Promise<MachineLoad["cpu"]> {
  const first = sampleCpus();
  if (first.length === 0) {
    return {
      percent: null,
      threads: 0,
      reason: "No CPU counters were reported.",
    };
  }
  await sleep(sampleMs);
  const second = sampleCpus();
  if (second.length === 0) {
    return {
      percent: null,
      threads: first.length,
      reason: "No CPU counters were reported.",
    };
  }
  const start = cpuTotals(first);
  const end = cpuTotals(second);
  const totalDelta = end.total - start.total;
  const idleDelta = end.idle - start.idle;
  if (totalDelta <= 0 || idleDelta < 0) {
    return {
      percent: null,
      threads: second.length,
      reason: "CPU counters did not advance between samples.",
    };
  }
  return {
    percent: clampPercent((1 - idleDelta / totalDelta) * 100),
    threads: second.length,
    reason: null,
  };
}

/** Reads current system memory usage. */
export function readMemoryLoad(
  total: () => number = totalmem,
  free: () => number = freemem,
): MachineLoad["memory"] {
  const totalBytes = total();
  const freeBytes = free();
  if (!Number.isFinite(totalBytes) || totalBytes <= 0 || !Number.isFinite(freeBytes)) {
    return {
      usedBytes: 0,
      totalBytes: 0,
      percent: null,
      reason: "Total memory could not be read.",
    };
  }
  const usedBytes = Math.max(0, Math.min(totalBytes, totalBytes - freeBytes));
  return {
    usedBytes,
    totalBytes,
    percent: clampPercent((usedBytes / totalBytes) * 100),
    reason: null,
  };
}

/** Reads the live load of CPU, memory and each graphics card without guessing missing values. */
export async function readMachineLoad(
  context: CliContext,
  options: {
    sampleCpus?: () => CpuInfo[];
    sampleMs?: number;
    drmRoot?: string;
    totalMem?: () => number;
    freeMem?: () => number;
  } = {},
): Promise<MachineLoad> {
  const { exec, platform, cwd, sleep } = context;
  const cpu = await readCpuLoad(sleep, options.sampleCpus, options.sampleMs);
  const memory = readMemoryLoad(options.totalMem, options.freeMem);
  const { gpus, gpuReason } =
    platform === "win32"
      ? readWindowsGpuLoad(exec, cwd)
      : platform === "darwin"
        ? readMacGpuLoad(exec, cwd)
        : platform === "linux"
          ? readLinuxGpuLoad(exec, cwd, options.drmRoot)
          : {
              gpus: [],
              gpuReason: `GPU load is not supported on ${platform}.`,
            };
  return { cpu, memory, gpus, gpuReason };
}
