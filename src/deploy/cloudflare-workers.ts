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

const WRANGLER_FILES = ["wrangler.jsonc", "wrangler.json", "wrangler.toml"] as const;
const TAIL_BANNER = /^(?:Successfully created tail\b|Connected to\b)/i;

/** Turns an app name into a valid target key for `vk.json`. */
export function slugifyTargetName(app: string): string {
  return (
    app
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "worker"
  );
}

/** Strips JSONC comments and trailing commas without touching quoted strings. */
export function stripJsonc(raw: string): string {
  const input = raw.replace(/^\uFEFF/, "");
  let withoutComments = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i] ?? "";
    const next = input[i + 1] ?? "";
    if (inString) {
      withoutComments += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      withoutComments += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < input.length && input[i] !== "\n") {
        i += 1;
      }
      if (i < input.length) {
        withoutComments += "\n";
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < input.length && !(input[i] === "*" && input[i + 1] === "/")) {
        if (input[i] === "\n") {
          withoutComments += "\n";
        }
        i += 1;
      }
      i += 1;
      continue;
    }
    withoutComments += ch;
  }

  let out = "";
  inString = false;
  escaped = false;
  for (let i = 0; i < withoutComments.length; i += 1) {
    const ch = withoutComments[i] ?? "";
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ",") {
      let j = i + 1;
      while (j < withoutComments.length && /\s/.test(withoutComments[j] ?? "")) {
        j += 1;
      }
      const after = withoutComments[j];
      if (after === "}" || after === "]") {
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/** Strips a `#` comment from a TOML line outside quoted strings. */
function stripTomlComment(line: string): string {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (quote === '"' && ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "#") {
      return line.slice(0, i);
    }
  }
  return line;
}

/** Extracts top-level `name` and `[env.<name>]` keys from a `wrangler.toml` file. */
export function parseWranglerToml(raw: string): { name: string | null; environments: string[] } {
  const input = raw.replace(/^\uFEFF/, "");
  let name: string | null = null;
  let inSection = false;
  const environments = new Set<string>();

  for (const rawLine of input.split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) {
      continue;
    }
    if (line.startsWith("[")) {
      inSection = true;
      const envMatch =
        /^\[\[?\s*env\.(?:"([a-zA-Z0-9][a-zA-Z0-9_-]*)"|'([a-zA-Z0-9][a-zA-Z0-9_-]*)'|([a-zA-Z0-9][a-zA-Z0-9_-]*))(?:\.[^\]]+)?\s*\]\]?$/.exec(
          line,
        );
      const envName = envMatch?.[1] ?? envMatch?.[2] ?? envMatch?.[3];
      if (envName) {
        environments.add(envName);
      }
      continue;
    }
    if (!inSection && name === null) {
      const nameMatch = /^name\s*=\s*(?:"([^"]*)"|'([^']*)')$/.exec(line);
      const value = (nameMatch?.[1] ?? nameMatch?.[2])?.trim();
      if (value) {
        name = value;
      }
    }
  }
  return { name, environments: [...environments] };
}

/** Parses a Wrangler config file (`json`, `jsonc`, or `toml`). */
function readWranglerConfig(file: string): { name: string; environments: string[] } {
  let content: string;
  try {
    content = readFileSync(file, "utf8");
  } catch (error) {
    throw new CliError(`Could not read ${file}: ${(error as Error).message}`);
  }
  if (file.toLowerCase().endsWith(".toml")) {
    const parsed = parseWranglerToml(content);
    if (!parsed.name) {
      throw new CliError(`${file} has no top-level "name".`);
    }
    return { name: parsed.name, environments: parsed.environments };
  }
  let data: unknown;
  try {
    data = JSON.parse(stripJsonc(content));
  } catch (error) {
    throw new CliError(`${file} is not valid JSON/JSONC: ${(error as Error).message}`);
  }
  if (!isRecord(data) || typeof data.name !== "string" || !data.name.trim()) {
    throw new CliError(`${file} has no "name".`);
  }
  const environments = isRecord(data.env)
    ? Object.keys(data.env).filter((key) => /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(key))
    : [];
  return { name: data.name.trim(), environments };
}

/** Finds a Wrangler config file inside `root`. */
function findWranglerConfig(root: string, configPath?: string): string | null {
  if (configPath !== undefined) {
    const full = path.resolve(root, configPath);
    const relative = path.relative(root, full);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new CliError(`Config file "${configPath}" must be inside the repo.`);
    }
    if (!existsSync(full) || statSync(full).isDirectory()) {
      throw new CliError(`Wrangler config file "${configPath}" was not found.`);
    }
    return full;
  }
  for (const candidate of WRANGLER_FILES) {
    const full = path.join(root, candidate);
    if (existsSync(full) && !statSync(full).isDirectory()) {
      return full;
    }
  }
  return null;
}

/** Builds target selection flags for Wrangler commands. */
function targetArgs(target: DeployTarget, environment?: string): string[] {
  const args = target.config ? ["--config", target.config] : ["--name", target.app];
  return environment ? [...args, "--env", environment] : args;
}

/** Extracts a JSON array from stdout, tolerating `{ result: [...] }` or banner lines. */
function extractJsonArray(output: string): unknown[] | null {
  const trimmed = output.trim();
  if (!trimmed) {
    return null;
  }
  const unwrap = (value: unknown): unknown[] | null => {
    if (Array.isArray(value)) {
      return value as unknown[];
    }
    if (isRecord(value) && Array.isArray(value.result)) {
      return value.result as unknown[];
    }
    return null;
  };
  try {
    return unwrap(JSON.parse(trimmed));
  } catch {
    const start = trimmed.indexOf("[");
    const end = trimmed.lastIndexOf("]");
    if (start === -1 || end <= start) {
      return null;
    }
    try {
      return unwrap(JSON.parse(trimmed.slice(start, end + 1)));
    } catch {
      return null;
    }
  }
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isoTimestamp(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return asString(value);
}

function formatLogMessage(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(" ");
  }
  if (typeof value === "string") {
    return value;
  }
  return value === undefined ? "" : JSON.stringify(value);
}

function parseTailItem(item: Record<string, unknown>): DeployLogEntry[] {
  const outcome = asString(item.outcome);
  const eventTimestamp = isoTimestamp(item.eventTimestamp);
  const entries: DeployLogEntry[] = [];

  if (Array.isArray(item.logs)) {
    for (const log of item.logs) {
      if (!isRecord(log)) {
        continue;
      }
      entries.push({
        timestamp: isoTimestamp(log.timestamp) ?? eventTimestamp,
        level: asString(log.level) ?? "log",
        message: redact(formatLogMessage(log.message)),
        outcome,
      });
    }
  }
  if (Array.isArray(item.exceptions)) {
    for (const exc of item.exceptions) {
      if (!isRecord(exc)) {
        continue;
      }
      const name = asString(exc.name) ?? "Error";
      const message = asString(exc.message) ?? "";
      entries.push({
        timestamp: isoTimestamp(exc.timestamp) ?? eventTimestamp,
        level: "error",
        message: redact(message ? `${name}: ${message}` : name),
        outcome,
      });
    }
  }
  if (entries.length === 0) {
    const event = isRecord(item.event) ? item.event : null;
    const request = event && isRecord(event.request) ? event.request : null;
    const method = request ? asString(request.method) : null;
    const url = request ? asString(request.url) : null;
    const fallback = method && url ? `${method} ${url}` : (outcome ?? "event");
    entries.push({
      timestamp: eventTimestamp,
      level: outcome === "ok" ? "info" : outcome ? "error" : "info",
      message: redact(fallback),
      outcome,
    });
  }
  return entries;
}

/** Cloudflare Workers deployment provider, backed by Wrangler read-only commands. */
export const cloudflareWorkers: DeployProvider = {
  id: "cloudflare-workers",
  title: "Cloudflare Workers",
  command: "wrangler",

  detect(root: string, configPath?: string): DetectedDeployTarget | null {
    const file = findWranglerConfig(root, configPath);
    if (!file) {
      return null;
    }
    const { name: app, environments } = readWranglerConfig(file);
    const config = path.relative(root, file).replaceAll("\\", "/");
    return {
      name: slugifyTargetName(app),
      target: {
        provider: "cloudflare-workers",
        app,
        config,
        environments,
      },
    };
  },

  versionsCommand(target: DeployTarget, environment?: string): [string, ...string[]] {
    return ["wrangler", "versions", "list", "--json", ...targetArgs(target, environment)];
  },

  parseVersions(output: string): DeployVersion[] {
    const items = extractJsonArray(output);
    if (!items) {
      const detail = redact(output.trim());
      const preview = detail.length > 200 ? `${detail.slice(0, 200)}...` : detail;
      throw new CliError(
        preview
          ? `wrangler returned invalid JSON for versions list: ${preview}`
          : "wrangler returned empty output instead of JSON for versions list.",
      );
    }
    const versions = items.flatMap((item): DeployVersion[] => {
      if (!isRecord(item)) {
        return [];
      }
      const id = asString(item.id);
      if (!id) {
        return [];
      }
      const metadata = isRecord(item.metadata) ? item.metadata : {};
      const annotations = isRecord(item.annotations) ? item.annotations : {};
      return [
        {
          id,
          number: asNumber(item.number),
          createdAt: asString(metadata.created_on),
          author: asString(metadata.author_email) ?? asString(metadata.author_id),
          message: asString(annotations["workers/message"]),
          tag: asString(annotations["workers/tag"]),
          active: null,
          percentage: null,
          source: asString(metadata.source),
        },
      ];
    });
    return versions.sort((a, b) => {
      if (a.number !== null && b.number !== null && a.number !== b.number) {
        return b.number - a.number;
      }
      if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
        return b.createdAt.localeCompare(a.createdAt);
      }
      return 0;
    });
  },

  deploymentsCommand(target: DeployTarget, environment?: string): [string, ...string[]] {
    return ["wrangler", "deployments", "list", "--json", ...targetArgs(target, environment)];
  },

  parseDeployments(output: string): Map<string, number> {
    const items = extractJsonArray(output);
    const active = new Map<string, number>();
    if (!items || items.length === 0) {
      return active;
    }
    const deployments = items.filter(isRecord);
    if (deployments.length === 0) {
      return active;
    }
    // Sort by created_on when available so the newest deployment wins regardless of API order.
    const sorted = [...deployments].sort((a, b) => {
      const timeA = asString(a.created_on) ?? "";
      const timeB = asString(b.created_on) ?? "";
      return timeA.localeCompare(timeB);
    });
    const latest = sorted[sorted.length - 1];
    if (!latest || !Array.isArray(latest.versions)) {
      return active;
    }
    for (const entry of latest.versions) {
      if (!isRecord(entry)) {
        continue;
      }
      const versionId = asString(entry.version_id);
      const percentage = asNumber(entry.percentage);
      if (versionId && percentage !== null) {
        active.set(versionId, percentage);
      }
    }
    return active;
  },

  logsCommand(
    target: DeployTarget,
    options: { environment?: string | undefined; limit?: number | undefined },
  ): [string, ...string[]] {
    const base = target.config
      ? ["wrangler", "tail", "--format", "json", "--config", target.config]
      : ["wrangler", "tail", target.app, "--format", "json"];
    const args = options.environment ? [...base, "--env", options.environment] : base;
    return args as [string, ...string[]];
  },

  parseLogs(output: string, limit?: number): DeployLogEntry[] {
    const entries: DeployLogEntry[] = [];
    let i = 0;
    const len = output.length;

    while (i < len) {
      while (i < len && /\s/.test(output[i] ?? "")) {
        i += 1;
      }
      if (i >= len) {
        break;
      }
      const ch = output[i];
      if (ch === "{" || ch === "[") {
        const start = i;
        let depth = 0;
        let inString = false;
        let escaped = false;
        let end = -1;
        for (let j = i; j < len; j += 1) {
          const c = output[j] ?? "";
          if (inString) {
            if (escaped) {
              escaped = false;
            } else if (c === "\\") {
              escaped = true;
            } else if (c === '"') {
              inString = false;
            }
            continue;
          }
          if (c === '"') {
            inString = true;
          } else if (c === "{" || c === "[") {
            depth += 1;
          } else if (c === "}" || c === "]") {
            depth -= 1;
            if (depth === 0) {
              end = j + 1;
              break;
            }
          }
        }
        if (end === -1) {
          // A cut-off JSON event at the end of a timed-out tail stream is skipped.
          break;
        }
        try {
          const parsed: unknown = JSON.parse(output.slice(start, end));
          if (isRecord(parsed)) {
            entries.push(...parseTailItem(parsed));
          } else if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (isRecord(item)) {
                entries.push(...parseTailItem(item));
              }
            }
          }
        } catch {
          // Ignore malformed JSON chunks rather than turning syntax lines into log entries.
        }
        i = end;
        continue;
      }
      const newline = output.indexOf("\n", i);
      const lineEnd = newline === -1 ? len : newline;
      const line = output.slice(i, lineEnd).trim();
      if (line && !TAIL_BANNER.test(line)) {
        entries.push({
          timestamp: null,
          level: null,
          message: redact(line),
          outcome: null,
        });
      }
      i = newline === -1 ? len : newline + 1;
    }
    if (limit !== undefined && entries.length > limit) {
      return entries.slice(entries.length - limit);
    }
    return entries;
  },
};
