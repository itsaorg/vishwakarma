// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, type CpuInfo } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import {
  parseMacIoreg,
  parseNvidiaLoad,
  parseWindowsGpuCounters,
  parseWindowsGpuSnapshot,
  readAmdSysfs,
  readCpuLoad,
  readMachineLoad,
  readMemoryLoad,
} from "../../src/hardware/load.js";
import type { Exec, MachineLoad } from "../../src/types/index.js";
import { fakeContext } from "../helpers.js";

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

const tempDirs: string[] = [];

function makeTempDir(files: Record<string, string>): string {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "vk-load-")));
  tempDirs.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const cpuSample = (idle: number, user: number): CpuInfo[] => [
  { model: "Test CPU", speed: 3000, times: { user, nice: 0, sys: 0, irq: 0, idle } },
];

const mockExec =
  (table: Record<string, { code: number | null; stdout?: string; stderr?: string }>): Exec =>
  (file) => ({
    code: table[file]?.code ?? null,
    stdout: table[file]?.stdout ?? "",
    stderr: table[file]?.stderr ?? "",
  });

describe("CPU and memory load", () => {
  it("computes CPU utilization from two snapshots", async () => {
    const samples = [cpuSample(100, 100), cpuSample(125, 175)];
    let index = 0;
    const cpu = await readCpuLoad(
      () => Promise.resolve(),
      () => samples[index++] ?? [],
      0,
    );
    expect(cpu).toEqual({ percent: 75, threads: 1, reason: null });
  });

  it("returns null with a reason when CPU counters do not advance", async () => {
    const same = cpuSample(100, 100);
    const cpu = await readCpuLoad(
      () => Promise.resolve(),
      () => same,
      0,
    );
    expect(cpu.percent).toBeNull();
    expect(cpu.reason).toBeTruthy();
  });

  it("computes memory usage and handles unreadable total memory", () => {
    expect(
      readMemoryLoad(
        () => 16 * GIB,
        () => 4 * GIB,
      ),
    ).toEqual({
      usedBytes: 12 * GIB,
      totalBytes: 16 * GIB,
      percent: 75,
      reason: null,
    });
    const bad = readMemoryLoad(
      () => 0,
      () => 0,
    );
    expect(bad.percent).toBeNull();
    expect(bad.reason).toBeTruthy();
  });
});

describe("GPU load parsers", () => {
  it("parses nvidia-smi output and marks N/A fields as null with reasons", () => {
    const parsed = parseNvidiaLoad(
      "NVIDIA GeForce RTX 2050, 0, 135, 4096, 71\r\nNVIDIA T4, [N/A], 500, 16384, [Not Supported]\n",
    );
    expect(parsed).toEqual([
      {
        name: "NVIDIA GeForce RTX 2050",
        utilizationPercent: 0,
        memoryUsedBytes: 135 * MIB,
        memoryTotalBytes: 4096 * MIB,
        temperatureC: 71,
        source: "nvidia-smi",
        reasons: {},
      },
      {
        name: "NVIDIA T4",
        utilizationPercent: null,
        memoryUsedBytes: 500 * MIB,
        memoryTotalBytes: 16384 * MIB,
        temperatureC: null,
        source: "nvidia-smi",
        reasons: {
          utilization: "nvidia-smi did not report utilization for this GPU.",
          temperature: "nvidia-smi did not report temperature for this GPU.",
        },
      },
    ]);
  });

  it("computes Windows GPU engine utilization per LUID using max across engine types", () => {
    const raw = JSON.stringify([
      {
        Name: "pid_100_luid_0x00000000_0x00001234_phys_0_eng_0_engtype_3D",
        UtilizationPercentage: 12,
      },
      {
        Name: "pid_200_luid_0x00000000_0x00001234_phys_0_eng_0_engtype_3D",
        UtilizationPercentage: 25,
      },
      {
        Name: "pid_100_luid_0x00000000_0x00001234_phys_0_eng_1_engtype_Copy",
        UtilizationPercentage: 5,
      },
      {
        Name: "pid_300_luid_0x00000000_0x00005678_phys_0_eng_0_engtype_3D",
        UtilizationPercentage: 80,
      },
      {
        Name: "pid_400_luid_0x00000000_0x00005678_phys_0_eng_0_engtype_3D",
        UtilizationPercentage: 40,
      },
    ]);
    expect(parseWindowsGpuCounters(raw)).toEqual([
      { luid: "luid_0x00000000_0x00001234_phys_0", utilizationPercent: 37 },
      { luid: "luid_0x00000000_0x00005678_phys_0", utilizationPercent: 100 },
    ]);
  });

  it("parses macOS ioreg IOAccelerator output without guessing missing values", () => {
    const output = [
      "Root  <class IORegistryEntry>",
      "+-o AGXAcceleratorG16G  <class AGXAcceleratorG16G, id 0x1000004f6>",
      "  {",
      '    "model" = "Apple M4"',
      '    "PerformanceStatistics" = {"Device Utilization %"=23,"In use system memory"=1073741824,"Alloc system memory"=2147483648}',
      "  }",
      "+-o AMDAccelerator  <class AMDAccelerator, id 0x200>",
      "  {",
      '    "PerformanceStatistics" = {"GPU Activity(%)"=50,"vramUsedBytes"=536870912,"vramTotalBytes"=8589934592,"Temperature(C)"=61}',
      "  }",
      "",
    ].join("\n");
    expect(parseMacIoreg(output)).toEqual([
      {
        name: "Apple M4",
        utilizationPercent: 23,
        memoryUsedBytes: GIB,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "ioreg",
        reasons: {
          memory: "ioreg did not report total GPU memory.",
          temperature: "ioreg did not report GPU temperature.",
        },
      },
      {
        name: "AMDAccelerator",
        utilizationPercent: 50,
        memoryUsedBytes: 512 * MIB,
        memoryTotalBytes: 8 * GIB,
        temperatureC: 61,
        source: "ioreg",
        reasons: {},
      },
    ]);
  });
});

describe("platform GPU load readers", () => {
  it("reads AMD gpu_busy_percent, VRAM and hwmon temperature from sysfs", () => {
    const drm = makeTempDir({
      "card0/device/product_name": "AMD Radeon RX 7800 XT\n",
      "card0/device/gpu_busy_percent": "42\n",
      "card0/device/mem_info_vram_used": String(2 * GIB),
      "card0/device/mem_info_vram_total": String(16 * GIB),
      "card0/device/hwmon/hwmon0/temp1_input": "57000\n",
      "card0-DP-1/status": "connected\n",
    });
    expect(readAmdSysfs(drm)).toEqual({
      gpus: [
        {
          name: "AMD Radeon RX 7800 XT",
          utilizationPercent: 42,
          memoryUsedBytes: 2 * GIB,
          memoryTotalBytes: 16 * GIB,
          temperatureC: 57,
          source: "amdgpu-sysfs",
          reasons: {},
        },
      ],
      reason: null,
    });
  });

  it("joins Windows DirectX adapter names by HIGH*2^32+LOW and ignores stale LastSeen keys", () => {
    const parentLastSeen = "134433474242923456";
    const snapshot = parseWindowsGpuSnapshot(
      JSON.stringify({
        lastSeen: parentLastSeen,
        adapters: [
          {
            Description: "Old Intel GPU",
            AdapterLuid: String(0xfec7),
            LastSeen: "134433474242923455",
          },
          {
            Description: "Intel(R) Iris(R) Xe Graphics",
            AdapterLuid: String(0xfec7),
            LastSeen: parentLastSeen,
          },
          {
            Description: "NVIDIA GeForce RTX 2050",
            AdapterLuid: String(0x10336),
            LastSeen: parentLastSeen,
          },
          {
            Description: "Microsoft Basic Render Driver",
            AdapterLuid: String(0x102a8),
            LastSeen: parentLastSeen,
          },
          {
            Description: "High LUID Adapter",
            AdapterLuid: "4294967298",
            LastSeen: parentLastSeen,
          },
        ],
        engines: [
          {
            Name: "pid_1_luid_0x00000000_0x0000FEC7_phys_0_eng_0_engtype_3D",
            UtilizationPercentage: 4,
          },
          {
            Name: "pid_2_luid_0x00000001_0x00000002_phys_0_eng_0_engtype_3D",
            UtilizationPercentage: 9,
          },
        ],
        memory: [
          {
            Name: "luid_0x00000000_0x0000FEC7_phys_0",
            DedicatedUsage: 0,
            SharedUsage: 817487872,
          },
        ],
      }),
    );
    expect(snapshot.names.get(0xfec7n)).toBe("Intel(R) Iris(R) Xe Graphics");
    expect(snapshot.names.get(0x10336n)).toBe("NVIDIA GeForce RTX 2050");
    expect(snapshot.names.get(0x102a8n)).toBe("Microsoft Basic Render Driver");
    expect(snapshot.names.get(4294967298n)).toBe("High LUID Adapter");
    expect(snapshot.adapters).toEqual([
      { luid: "luid_0x00000000_0x0000fec7_phys_0", utilizationPercent: 4 },
      { luid: "luid_0x00000001_0x00000002_phys_0", utilizationPercent: 9 },
    ]);
    expect(snapshot.memory.get("luid_0x00000000_0x0000fec7_phys_0")).toEqual({
      dedicatedUsage: 0,
      sharedUsage: 817487872,
    });
  });

  it("uses Windows counters for utilization and nvidia-smi for memory and temperature on a single GPU", async () => {
    const snapshotJson = JSON.stringify({
      lastSeen: "134433474242923456",
      adapters: [],
      engines: [
        {
          Name: "pid_1_luid_0x00000000_0x00001234_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 18,
        },
      ],
      memory: [],
    });
    const exec: Exec = (file, args) => {
      if (file === "powershell.exe") {
        const script = Buffer.from(args[3] ?? "", "base64").toString("utf16le");
        return script.includes("GPUPerformanceCounters_GPUEngine")
          ? { code: 0, stdout: snapshotJson, stderr: "" }
          : { code: 0, stdout: "NVIDIA GeForce RTX 2050|4294967296\r\n", stderr: "" };
      }
      if (file === "nvidia-smi") {
        return {
          code: 0,
          stdout: args[0]?.includes("utilization.gpu")
            ? "NVIDIA GeForce RTX 2050, 9, 256, 4096, 65\r\n"
            : "NVIDIA GeForce RTX 2050, 4096\r\n",
          stderr: "",
        };
      }
      return { code: null, stdout: "", stderr: "" };
    };
    const context = fakeContext({ platform: "win32", exec });
    const load = await readMachineLoad(context, { sampleMs: 0 });
    expect(load.gpus).toEqual([
      {
        name: "NVIDIA GeForce RTX 2050",
        utilizationPercent: 18,
        memoryUsedBytes: 256 * MIB,
        memoryTotalBytes: 4096 * MIB,
        temperatureC: 65,
        source: "windows-counters+nvidia-smi",
        reasons: {},
      },
    ]);
  });

  it("merges Windows dual-GPU laptop data into two named cards in one PowerShell call", async () => {
    const parentLastSeen = "134433474242923456";
    const snapshotJson = JSON.stringify({
      lastSeen: parentLastSeen,
      adapters: [
        {
          Description: "Stale Intel Card",
          AdapterLuid: String(0xfec7),
          LastSeen: "134433474242923455",
        },
        {
          Description: "Intel(R) Iris(R) Xe Graphics",
          AdapterLuid: String(0xfec7),
          LastSeen: parentLastSeen,
        },
        {
          Description: "NVIDIA GeForce RTX 2050",
          AdapterLuid: String(0x10336),
          LastSeen: parentLastSeen,
        },
        {
          Description: "Microsoft Basic Render Driver",
          AdapterLuid: String(0x102a8),
          LastSeen: parentLastSeen,
        },
      ],
      engines: [
        {
          Name: "pid_10_luid_0x00000000_0x0000FEC7_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 12,
        },
        {
          Name: "pid_20_luid_0x00000000_0x00010336_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 34,
        },
        {
          Name: "pid_30_luid_0x00000000_0x000102A8_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 1,
        },
      ],
      memory: [
        {
          Name: "luid_0x00000000_0x0000FEC7_phys_0",
          DedicatedUsage: 0,
          SharedUsage: 817487872,
        },
        {
          Name: "luid_0x00000000_0x00010336_phys_0",
          DedicatedUsage: 79228928,
          SharedUsage: 26902528,
        },
        {
          Name: "luid_0x00000000_0x000102A8_phys_0",
          DedicatedUsage: 0,
          SharedUsage: 8192,
        },
      ],
    });
    const calls: string[] = [];
    const exec: Exec = (file, args) => {
      calls.push(file);
      if (file === "powershell.exe") {
        const script = Buffer.from(args[3] ?? "", "base64").toString("utf16le");
        expect(script).toContain("GPUPerformanceCounters_GPUEngine");
        expect(script).toContain("GPUPerformanceCounters_GPUAdapterMemory");
        expect(script).toContain("HKLM:\\SOFTWARE\\Microsoft\\DirectX");
        return { code: 0, stdout: snapshotJson, stderr: "" };
      }
      if (file === "nvidia-smi") {
        return {
          code: 0,
          stdout: "NVIDIA GeForce RTX 2050, 9, 135, 4096, 61\r\n",
          stderr: "",
        };
      }
      return { code: null, stdout: "", stderr: "" };
    };
    const context = fakeContext({ platform: "win32", exec });
    const load = await readMachineLoad(context, { sampleMs: 0 });
    expect(calls).toEqual(["powershell.exe", "nvidia-smi"]);
    expect(load.gpus).toEqual([
      {
        name: "Intel(R) Iris(R) Xe Graphics",
        utilizationPercent: 12,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "windows-counters",
        reasons: {
          memory: "This GPU shares system memory.",
          temperature: "Windows GPU counters do not report temperature.",
        },
      },
      {
        name: "NVIDIA GeForce RTX 2050",
        utilizationPercent: 34,
        memoryUsedBytes: 135 * MIB,
        memoryTotalBytes: 4096 * MIB,
        temperatureC: 61,
        source: "windows-counters+nvidia-smi",
        reasons: {},
      },
    ]);
  });

  it("uses DedicatedUsage for non-NVIDIA cards with dedicated memory and keeps unnamed LUIDs", async () => {
    const parentLastSeen = "134433474242923456";
    const snapshotJson = JSON.stringify({
      lastSeen: parentLastSeen,
      adapters: [
        {
          Description: "AMD Radeon RX 7800 XT",
          AdapterLuid: String(0x20001),
          LastSeen: parentLastSeen,
        },
      ],
      engines: [
        {
          Name: "pid_1_luid_0x00000000_0x00020001_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 45,
        },
        {
          Name: "pid_2_luid_0x00000000_0x00020002_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 7,
        },
      ],
      memory: [
        {
          Name: "luid_0x00000000_0x00020001_phys_0",
          DedicatedUsage: 2 * GIB,
          SharedUsage: 128 * MIB,
        },
      ],
    });
    const calls: string[] = [];
    const exec: Exec = (file) => {
      calls.push(file);
      if (file === "powershell.exe") {
        return { code: 0, stdout: snapshotJson, stderr: "" };
      }
      return { code: null, stdout: "", stderr: "" };
    };
    const context = fakeContext({ platform: "win32", exec });
    const load = await readMachineLoad(context, { sampleMs: 0 });
    expect(calls).toEqual(["powershell.exe", "nvidia-smi"]);
    expect(load.gpus).toEqual([
      {
        name: "AMD Radeon RX 7800 XT",
        utilizationPercent: 45,
        memoryUsedBytes: 2 * GIB,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "windows-counters",
        reasons: {
          memory: "Windows GPU adapter memory counters do not report total dedicated memory.",
          temperature: "Windows GPU counters do not report temperature.",
        },
      },
      {
        name: "GPU (luid_0x00000000_0x00020002_phys_0)",
        utilizationPercent: 7,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "windows-counters",
        reasons: {
          memory:
            "Windows did not report an adapter name for this LUID, so memory and temperature could not be matched.",
          temperature:
            "Windows did not report an adapter name for this LUID, so memory and temperature could not be matched.",
        },
      },
    ]);
  });

  it("keeps duplicate-named Windows cards separate from nvidia-smi with reasons", async () => {
    const parentLastSeen = "134433474242923456";
    const snapshotJson = JSON.stringify({
      lastSeen: parentLastSeen,
      adapters: [
        {
          Description: "NVIDIA GeForce RTX 4090",
          AdapterLuid: String(0x30001),
          LastSeen: parentLastSeen,
        },
        {
          Description: "NVIDIA GeForce RTX 4090",
          AdapterLuid: String(0x30002),
          LastSeen: parentLastSeen,
        },
      ],
      engines: [
        {
          Name: "pid_1_luid_0x00000000_0x00030001_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 10,
        },
        {
          Name: "pid_2_luid_0x00000000_0x00030002_phys_0_eng_0_engtype_3D",
          UtilizationPercentage: 40,
        },
      ],
      memory: [],
    });
    const exec: Exec = (file) =>
      file === "powershell.exe"
        ? { code: 0, stdout: snapshotJson, stderr: "" }
        : file === "nvidia-smi"
          ? {
              code: 0,
              stdout:
                "NVIDIA GeForce RTX 4090, 12, 1024, 24576, 55\nNVIDIA GeForce RTX 4090, 38, 2048, 24576, 62\n",
              stderr: "",
            }
          : { code: null, stdout: "", stderr: "" };
    const context = fakeContext({ platform: "win32", exec });
    const load = await readMachineLoad(context, { sampleMs: 0 });
    const reason =
      'Multiple graphics cards share the name "NVIDIA GeForce RTX 4090", so nvidia-smi values could not be matched.';
    expect(load.gpus).toEqual([
      {
        name: "NVIDIA GeForce RTX 4090",
        utilizationPercent: 10,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "windows-counters",
        reasons: { memory: reason, temperature: reason },
      },
      {
        name: "NVIDIA GeForce RTX 4090",
        utilizationPercent: 40,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "windows-counters",
        reasons: { memory: reason, temperature: reason },
      },
      {
        name: "NVIDIA GeForce RTX 4090",
        utilizationPercent: 12,
        memoryUsedBytes: GIB,
        memoryTotalBytes: 24 * GIB,
        temperatureC: 55,
        source: "nvidia-smi",
        reasons: {},
      },
      {
        name: "NVIDIA GeForce RTX 4090",
        utilizationPercent: 38,
        memoryUsedBytes: 2 * GIB,
        memoryTotalBytes: 24 * GIB,
        temperatureC: 62,
        source: "nvidia-smi",
        reasons: {},
      },
    ]);
  });

  it("reports unreadable GPUs without guessing when Windows counters fail", async () => {
    const context = fakeContext({
      platform: "win32",
      exec: mockExec({
        "powershell.exe": { code: 1, stderr: "blocked" },
        "nvidia-smi": { code: null },
      }),
    });
    const load = await readMachineLoad(context, { sampleMs: 0 });
    expect(load.gpus).toEqual([]);
    expect(load.gpuReason).toContain("Windows GPU counters could not be read.");
    expect(load.gpuReason).toContain("nvidia-smi is not installed.");
  });

  it("uses AMD sysfs on Linux when nvidia-smi is absent", async () => {
    const drm = makeTempDir({
      "card1/device/gpu_busy_percent": "63\n",
    });
    const context = fakeContext({ platform: "linux", exec: mockExec({}) });
    const load = await readMachineLoad(context, { sampleMs: 0, drmRoot: drm });
    expect(load.gpus).toEqual([
      {
        name: "AMD GPU (card1)",
        utilizationPercent: 63,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "amdgpu-sysfs",
        reasons: {
          memory: "VRAM usage files were not available in sysfs.",
          temperature: "Temperature sensor was not available in sysfs.",
        },
      },
    ]);
  });

  it("uses ioreg on macOS and reports missing values when unavailable", async () => {
    const context = fakeContext({
      platform: "darwin",
      exec: mockExec({
        ioreg: { code: 1, stderr: "permission denied" },
        system_profiler: {
          code: 0,
          stdout: JSON.stringify({ SPDisplaysDataType: [{ sppci_model: "Apple M4" }] }),
        },
      }),
    });
    const load = await readMachineLoad(context, { sampleMs: 0 });
    expect(load.gpus).toEqual([
      {
        name: "Apple M4",
        utilizationPercent: null,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
        source: "ioreg",
        reasons: {
          utilization: "permission denied",
          memory: "permission denied",
          temperature: "permission denied",
        },
      },
    ]);
  });
});

describe("vk machine load command", () => {
  it("prints JSON with CPU, memory and GPU load", async () => {
    const context = fakeContext({
      platform: "linux",
      exec: mockExec({
        "nvidia-smi": {
          code: 0,
          stdout: "NVIDIA GeForce RTX 4090, 55, 4096, 24576, 62\n",
        },
      }),
    });
    expect(await runCli(["machine", "load", "--json"], context)).toBe(0);
    const body = JSON.parse(context.out()) as {
      ok: boolean;
      load: MachineLoad;
      warnings: string[];
    };
    expect(body.ok).toBe(true);
    expect(body.warnings).toEqual([]);
    expect(body.load.memory.totalBytes).toBeGreaterThan(0);
    expect(body.load.gpus[0]).toMatchObject({
      name: "NVIDIA GeForce RTX 4090",
      utilizationPercent: 55,
      memoryUsedBytes: 4 * GIB,
      memoryTotalBytes: 24 * GIB,
      temperatureC: 62,
      source: "nvidia-smi",
    });
  });

  it("prints readable text showing reasons when values cannot be read", async () => {
    const context = fakeContext({
      platform: "linux",
      exec: mockExec({}),
    });
    expect(await runCli(["machine", "load"], context)).toBe(0);
    const out = context.out();
    expect(out).toContain("CPU");
    expect(out).toContain("RAM");
    expect(out).toContain("GPU");
    expect(out).toContain("nvidia-smi is not installed.");
  });
});
