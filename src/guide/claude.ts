// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ClaudeHook, ClaudeSettings } from "../types/index.js";
import { isRecord } from "../util/read-json.js";

const EVENT = "PreToolUse";

/** Tells our hooks from the ones of other tools. */
const isOurs = (hook: ClaudeHook): boolean =>
  Array.isArray(hook.args) && hook.args.slice(-2).join(" ") === "guide hook";

const read = (file: string): string => (existsSync(file) ? readFileSync(file, "utf8") : "");

/** Reads the settings of Claude Code, or null when they have another shape than expected. */
function parse(text: string): ClaudeSettings | null {
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, "") || "{}");
    const hooks = isRecord(value) ? (value.hooks ?? {}) : null;
    const groups = isRecord(hooks) ? (hooks[EVENT] ?? []) : null;
    const isKnown =
      Array.isArray(groups) &&
      groups.every((group) => isRecord(group) && Array.isArray(group.hooks));
    return isKnown ? (value as ClaudeSettings) : null;
  } catch {
    return null;
  }
}

/** Writes JSON the way the file was written before. */
function format(settings: ClaudeSettings, like: string): string {
  const indent = /^\{\r?\n([ \t]+)/.exec(like)?.[1] ?? "  ";
  const text = JSON.stringify(settings, null, indent) + (/\n$/.test(like) || !like ? "\n" : "");
  return like.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text;
}

/** The settings without our hooks, and without the lists that only we needed. */
function without(settings: ClaudeSettings): ClaudeSettings {
  const { [EVENT]: groups = [], ...events } = settings.hooks ?? {};
  if (!groups.some(({ hooks }) => hooks.some(isOurs))) {
    return settings;
  }
  const kept = groups
    .map((group) => ({ ...group, hooks: group.hooks.filter((hook) => !isOurs(hook)) }))
    .filter(({ hooks }, index) => hooks.length > 0 || groups[index]?.hooks.length === 0);
  const hooks = kept.length > 0 ? { ...settings.hooks, [EVENT]: kept } : events;
  if (Object.keys(hooks).length > 0) {
    return { ...settings, hooks };
  }
  const rest = { ...settings };
  delete rest.hooks;
  return rest;
}

export const canHook = (file: string): boolean => parse(read(file)) !== null;

export const isHooked = (file: string): boolean =>
  parse(read(file))?.hooks?.[EVENT]?.some(({ hooks }) => hooks.some(isOurs)) ?? false;

/** Lets Claude Code ask vk before it runs a git or gh command. */
export function addHook(file: string, main: string): void {
  const text = read(file);
  const settings = without(parse(text) ?? {});
  const hooks = ["Bash(git *)", "Bash(gh *)", "PowerShell(git *)", "PowerShell(gh *)"].map(
    (rule): ClaudeHook => ({
      type: "command",
      if: rule,
      command: "node",
      args: [main, "guide", "hook"],
      timeout: 20,
    }),
  );
  const group = { matcher: "Bash|PowerShell", hooks };
  const events = { ...settings.hooks, [EVENT]: [...(settings.hooks?.[EVENT] ?? []), group] };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, format({ ...settings, hooks: events }, text));
}

/** Takes our hooks out, and leaves everything else. */
export function removeHook(file: string): void {
  const text = read(file);
  const settings = parse(text);
  if (!settings || !isHooked(file)) {
    return;
  }
  const rest = without(settings);
  if (Object.keys(rest).length === 0) {
    rmSync(file);
  } else {
    writeFileSync(file, format(rest, text));
  }
}
