// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { ExitCode } from "../cli/exit-code.js";
import { loadConfig } from "../config/load.js";
import {
  checkDisks,
  checkGit,
  checkGithubAuth,
  checkNpmAuth,
  checkPath,
  checkRuntimes,
  checkTools,
} from "../doctor/checks.js";
import { profileHardware } from "../hardware/profile.js";
import type { CliContext, CommandResult, HardwareProfile } from "../types/index.js";
import { findRepoRoot } from "../util/repo-root.js";

const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
const MARKS = { ok: "✅", warn: "⚠️ ", fail: "❌" } as const;

/** Describes the machine in a few lines. */
function describe(hardware: HardwareProfile): string[] {
  const { cpu, ramBytes, gpus, modelTier } = hardware;
  return [
    `CPU      ${cpu.model} (${String(cpu.threads)} threads)`,
    `RAM      ${gb(ramBytes)}`,
    ...gpus.map(
      ({ name, vramBytes }) =>
        `GPU      ${name}${vramBytes === null ? "" : ` (${gb(vramBytes)} of video memory)`}`,
    ),
    `Models   ${modelTier === 0 ? "CPU only" : `${String(modelTier)} GB tier`}`,
  ];
}

/** `vk machine profile`: only the hardware, so nothing else can make it fail. */
export function machineProfile(context: CliContext): CommandResult {
  const hardware = profileHardware(context);
  const { disks, modelStores } = hardware;
  return {
    data: { hardware },
    text: [
      ...describe(hardware),
      ...disks.map(({ mount, freeBytes }) => `Disk     ${mount} (${gb(freeBytes)} free)`),
      ...modelStores.map(({ id, folder }) => `Store    ${id}: ${folder}`),
    ],
  };
}

/** `vk doctor`: checks the machine and the repo, and gives a fix for each problem. */
export function doctor(context: CliContext): CommandResult {
  const root = findRepoRoot(context.cwd);
  const { config, warnings } = loadConfig(root);
  const hardware = profileHardware(context);
  const checks = [
    ...checkRuntimes(context, config),
    ...checkTools(context),
    ...checkPath(context),
    ...checkGit(context, root),
    ...checkGithubAuth(context),
    ...checkNpmAuth(context, root),
    ...checkDisks(hardware),
  ];
  const count = (state: string): number => checks.filter((check) => check.state === state).length;
  const failed = count("fail");
  return {
    data: { checks, hardware },
    text: [
      ...describe(hardware),
      "",
      ...checks.flatMap(({ id, state, detail, fix }) => [
        `${MARKS[state]} ${id}: ${detail}`,
        ...(fix ? [`   Fix: ${fix}`] : []),
      ]),
      "",
      `${String(failed)} failed, ${String(count("warn"))} warnings.`,
    ],
    warnings,
    exitCode: failed > 0 ? ExitCode.error : ExitCode.success,
  };
}
