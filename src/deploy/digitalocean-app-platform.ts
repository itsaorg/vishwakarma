// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import { redact } from "../output/redact.js";
import type {
  DeployLogEntry,
  DeployProvider,
  DeployTarget,
  DeployVersion,
  DetectedDeployTarget,
} from "../types/index.js";
import { isRecord } from "../util/read-json.js";
import { slugifyTargetName } from "./cloudflare-workers.js";
import { digitalOceanChanges } from "./digitalocean-changes.js";

const DO_SPEC_DIR_FILES = [".do/app.yaml", ".do/app.yml"] as const;
const DO_SPEC_ROOT_FILES = ["app.yaml", "app.yml"] as const;
const DO_SPEC_KEYS = new Set([
  "services",
  "static_sites",
  "workers",
  "jobs",
  "functions",
  "databases",
  "ingress",
  "domains",
  "region",
  "alerts",
  "envs",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOG_LINE_PATTERN =
  /^([a-zA-Z0-9._-]+)\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))\s+(.*)$/;

/** Strips a `#` YAML comment outside quoted strings. */
function stripYamlComment(line: string): string {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (quote) {
      if (quote === '"') {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          quote = null;
        }
      } else if (ch === "'") {
        if (line[i + 1] === "'") {
          i += 1;
        } else {
          quote = null;
        }
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1] ?? ""))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function unquoteYaml(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\(["\\])/g, "$1")
      .trim();
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'").trim();
  }
  return trimmed;
}

/** Reads the top-level `name` and checks whether a YAML file looks like a DO App Spec. */
export function parseAppSpec(raw: string): { name: string | null; isAppSpec: boolean } {
  const input = raw.replace(/^\uFEFF/, "");
  let name: string | null = null;
  let isAppSpec = false;

  for (const rawLine of input.split(/\r?\n/)) {
    if (/^\s/.test(rawLine)) {
      continue;
    }
    const line = stripYamlComment(rawLine).trim();
    if (!line || line === "---" || line === "...") {
      continue;
    }
    const match = /^([a-zA-Z_][a-zA-Z0-9_-]*)\s*:(.*)$/.exec(line);
    if (!match) {
      continue;
    }
    const key = match[1] ?? "";
    const rest = match[2] ?? "";
    if (DO_SPEC_KEYS.has(key)) {
      isAppSpec = true;
    }
    if (key === "name" && name === null) {
      const value = unquoteYaml(rest);
      if (value) {
        name = value;
      }
    }
  }
  return { name, isAppSpec };
}

/** Finds a DigitalOcean App Spec file inside `root`. */
function findAppSpec(root: string, configPath?: string): string | null {
  if (configPath !== undefined) {
    const full = path.resolve(root, configPath);
    const relative = path.relative(root, full);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new CliError(`Config file "${configPath}" must be inside the repo.`);
    }
    if (!existsSync(full) || statSync(full).isDirectory()) {
      throw new CliError(`DigitalOcean app spec "${configPath}" was not found.`);
    }
    return full;
  }
  for (const candidate of DO_SPEC_DIR_FILES) {
    const full = path.join(root, candidate);
    if (existsSync(full) && !statSync(full).isDirectory()) {
      return full;
    }
  }
  for (const candidate of DO_SPEC_ROOT_FILES) {
    const full = path.join(root, candidate);
    if (!existsSync(full) || statSync(full).isDirectory()) {
      continue;
    }
    try {
      const content = readFileSync(full, "utf8");
      if (parseAppSpec(content).isAppSpec) {
        return full;
      }
    } catch {
      // Skip unreadable candidate files during auto-detection.
    }
  }
  return null;
}

function readAppSpec(file: string): string {
  let content: string;
  try {
    content = readFileSync(file, "utf8");
  } catch (error) {
    throw new CliError(`Could not read ${file}: ${(error as Error).message}`);
  }
  const { name } = parseAppSpec(content);
  if (!name) {
    throw new CliError(`${file} has no top-level "name".`);
  }
  return name;
}

function contextArgs(target: DeployTarget): string[] {
  return target.context ? ["--context", target.context] : [];
}

/** Extracts a JSON array from stdout, treating JSON `null` (empty Go slice) as `[]`. */
function extractJsonArray(output: string): unknown[] | null {
  const trimmed = output.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed === "null") {
    return [];
  }
  try {
    const value: unknown = JSON.parse(trimmed);
    return Array.isArray(value) ? value : null;
  } catch {
    const start = trimmed.indexOf("[");
    const end = trimmed.lastIndexOf("]");
    if (start === -1 || end <= start) {
      return null;
    }
    try {
      const value: unknown = JSON.parse(trimmed.slice(start, end + 1));
      return Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  }
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function previewInvalid(output: string, what: string): string {
  const detail = redact(output.trim());
  const preview = detail.length > 200 ? `${detail.slice(0, 200)}...` : detail;
  return preview
    ? `doctl returned invalid JSON for ${what}: ${preview}`
    : `doctl returned empty output instead of JSON for ${what}.`;
}

function parseLogLine(line: string): DeployLogEntry {
  const match = LOG_LINE_PATTERN.exec(line);
  if (!match) {
    return {
      timestamp: null,
      level: null,
      message: redact(line),
      outcome: null,
    };
  }
  const component = match[1] ?? "";
  const timestamp = match[2] ?? null;
  const body = (match[3] ?? "").trim();

  if (body.startsWith("{") && body.endsWith("}")) {
    try {
      const parsed: unknown = JSON.parse(body);
      if (isRecord(parsed)) {
        const level = asString(parsed.level);
        const text = asString(parsed.message) ?? asString(parsed.msg) ?? body;
        return {
          timestamp,
          level,
          message: redact(component ? `[${component}] ${text}` : text),
          outcome: null,
        };
      }
    } catch {
      // Fall through to plain line handling when the body is not valid JSON.
    }
  }
  return {
    timestamp,
    level: null,
    message: redact(component ? `[${component}] ${body}` : body),
    outcome: null,
  };
}

/** DigitalOcean App Platform deployment provider, backed by read-only `doctl` commands. */
export const digitalOceanAppPlatform: DeployProvider = {
  id: "digitalocean-app-platform",
  title: "DigitalOcean App Platform",
  command: "doctl",
  supportsContext: true,
  change: digitalOceanChanges,

  detect(root: string, configPath?: string): DetectedDeployTarget | null {
    const file = findAppSpec(root, configPath);
    if (!file) {
      return null;
    }
    const app = readAppSpec(file);
    const config = path.relative(root, file).replaceAll("\\", "/");
    return {
      name: slugifyTargetName(app),
      target: {
        provider: "digitalocean-app-platform",
        app,
        config,
        environments: [],
      },
    };
  },

  resolveAppCommand(target: DeployTarget): [string, ...string[]] | null {
    if (UUID_PATTERN.test(target.app)) {
      return null;
    }
    return ["doctl", "apps", "list", "--output", "json", ...contextArgs(target)];
  },

  parseAppId(output: string, target: DeployTarget): string {
    const items = extractJsonArray(output);
    if (!items) {
      throw new CliError(previewInvalid(output, "apps list"));
    }
    const matches = items.filter((item): item is Record<string, unknown> => {
      if (!isRecord(item)) {
        return false;
      }
      const spec = isRecord(item.spec) ? item.spec : null;
      return item.id === target.app || spec?.name === target.app;
    });
    const where = target.context ? ` in context "${target.context}"` : "";
    if (matches.length === 0) {
      throw new CliError(`DigitalOcean app "${target.app}" was not found${where}.`);
    }
    if (matches.length > 1) {
      throw new CliError(
        `More than one DigitalOcean app is named "${target.app}"${where}. Set "app" to its UUID.`,
      );
    }
    const id = asString(matches[0]?.id);
    if (!id) {
      throw new CliError(`DigitalOcean app "${target.app}" has no id in doctl output.`);
    }
    return id;
  },

  versionsCommand(target: DeployTarget): [string, ...string[]] {
    return [
      "doctl",
      "apps",
      "list-deployments",
      target.app,
      "--output",
      "json",
      ...contextArgs(target),
    ];
  },

  parseVersions(output: string): DeployVersion[] {
    const items = extractJsonArray(output);
    if (!items) {
      throw new CliError(previewInvalid(output, "apps list-deployments"));
    }
    const versions = items.flatMap((item): DeployVersion[] => {
      if (!isRecord(item)) {
        return [];
      }
      const id = asString(item.id);
      if (!id) {
        return [];
      }
      const phase = asString(item.phase);
      const causeDetails = isRecord(item.cause_details) ? item.cause_details : null;
      const userAction =
        causeDetails && isRecord(causeDetails.digitalocean_user_action)
          ? causeDetails.digitalocean_user_action
          : null;
      const gitPush =
        causeDetails && isRecord(causeDetails.git_push) ? causeDetails.git_push : null;
      const docrPush =
        causeDetails && isRecord(causeDetails.docr_push) ? causeDetails.docr_push : null;

      const author =
        (userAction ? (asString(userAction.email) ?? asString(userAction.name)) : null) ??
        (gitPush ? asString(gitPush.user_name) : null);
      const rawMessage =
        (gitPush ? asString(gitPush.commit_message) : null) ?? asString(item.cause);
      const tag =
        (gitPush ? asString(gitPush.branch) : null) ?? (docrPush ? asString(docrPush.tag) : null);
      const isActive = phase !== null ? phase === "ACTIVE" : null;

      return [
        {
          id,
          number: null,
          createdAt: asString(item.created_at),
          author,
          message: rawMessage ? redact(rawMessage) : null,
          tag,
          active: isActive,
          percentage: isActive ? 100 : null,
          source: phase,
        },
      ];
    });
    return versions.sort((a, b) => {
      if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
        return b.createdAt.localeCompare(a.createdAt);
      }
      return 0;
    });
  },

  logsCommand(
    target: DeployTarget,
    options: { environment?: string | undefined; limit?: number | undefined },
  ): [string, ...string[]] {
    const args = ["doctl", "apps", "logs", target.app];
    if (options.limit !== undefined) {
      args.push("--tail", String(options.limit));
    }
    args.push(...contextArgs(target));
    return args as [string, ...string[]];
  },

  parseLogs(output: string, limit?: number): DeployLogEntry[] {
    const entries: DeployLogEntry[] = [];
    for (const rawLine of output.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }
      entries.push(parseLogLine(line));
    }
    if (limit !== undefined && entries.length > limit) {
      return entries.slice(entries.length - limit);
    }
    return entries;
  },
};
