// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseLspci, parseMac, parseNvidia, readGpus } from "../../src/hardware/gpus.js";
import { modelStores, profileHardware } from "../../src/hardware/profile.js";
import { canRunOnCpu, modelTier } from "../../src/hardware/tiers.js";
import type { Exec } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

const GIB = 1024 ** 3;
const answers =
  (table: Record<string, string>): Exec =>
  (file) => ({ code: file in table ? 0 : null, stdout: table[file] ?? "", stderr: "" });

describe("model tiers", () => {
  it.each([
    [null, 0],
    [2, 0],
    [4, 4],
    [6, 4],
    [7.996, 8],
    [12, 12],
    [15.99, 16],
    [23.99, 24],
    [48, 24],
  ])("puts %s GB of video memory in tier %s", (gb, tier) => {
    expect(modelTier(gb === null ? null : gb * GIB)).toBe(tier);
  });

  it("needs twice the model size in RAM for the CPU", () => {
    expect(canRunOnCpu(16 * GIB, 8 * GIB)).toBe(true);
    expect(canRunOnCpu(16 * GIB, 8 * GIB + 1)).toBe(false);
  });
});

describe("GPU readers", () => {
  it("reads nvidia-smi, and ignores anything else it prints", () => {
    expect(parseNvidia("NVIDIA GeForce RTX 2050, 4096\r\nNo devices\n")).toEqual([
      { name: "NVIDIA GeForce RTX 2050", vramBytes: 4 * GIB },
    ]);
  });

  it("combines nvidia-smi with the other cards on Windows", () => {
    const exec = answers({
      "nvidia-smi": "NVIDIA GeForce RTX 2050, 4096",
      "powershell.exe": "Intel(R) Iris(R) Xe Graphics|\r\nNVIDIA GeForce RTX 2050|4294967296\r\n",
    });
    expect(readGpus(exec, "win32", ".")).toEqual([
      { name: "NVIDIA GeForce RTX 2050", vramBytes: 4 * GIB },
      { name: "Intel(R) Iris(R) Xe Graphics", vramBytes: null },
    ]);
  });

  it("reads macOS and Linux", () => {
    const mac = {
      SPDisplaysDataType: [
        { sppci_model: "Apple M4" },
        { _name: "AMD Radeon", spdisplays_vram: "8 GB" },
        { spdisplays_vram: "1536 MB" },
      ],
    };
    expect(parseMac(JSON.stringify(mac))).toEqual([
      { name: "Apple M4", vramBytes: null },
      { name: "AMD Radeon", vramBytes: 8 * GIB },
      { name: "Unknown GPU", vramBytes: 1.5 * GIB },
    ]);
    expect(parseLspci("00:02.0 VGA compatible controller: Intel UHD\n00:03.0 Audio: x")).toEqual([
      { name: "Intel UHD", vramBytes: null },
    ]);
    expect(readGpus(answers({ lspci: "01:00.0 3D controller: X" }), "linux", ".")).toHaveLength(1);
  });

  it("returns nothing instead of failing", () => {
    expect(readGpus(answers({}), "win32", ".")).toEqual([]);
    expect(readGpus(answers({}), "linux", ".")).toEqual([]);
    expect(readGpus(answers({ system_profiler: "not json" }), "darwin", ".")).toEqual([]);
  });
});

describe("hardware profile", () => {
  it("follows OLLAMA_MODELS and HF_HOME to another drive", () => {
    const folder = path.join(tempTree(), "models");
    const stores = modelStores({ OLLAMA_MODELS: folder }, tempTree());
    expect(stores[0]?.folder).toBe(folder);
    expect(stores[1]?.folder).toMatch(/huggingface$/);
    expect(stores.every((store) => store.freeBytes > 0)).toBe(true);
  });

  it("profiles this machine without a GPU", () => {
    const profile = profileHardware(fakeContext());
    expect(profile.cpu.threads).toBeGreaterThan(0);
    expect(profile.ramBytes).toBeGreaterThan(0);
    expect(profile.disks.length).toBeGreaterThan(0);
    expect(profile).toMatchObject({ gpus: [], modelTier: 0 });
  });
});
