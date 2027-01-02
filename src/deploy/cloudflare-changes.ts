// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { CliError } from "../cli/cli-error.js";
import type { DeployChanges } from "../types/index.js";
import { isRecord } from "../util/read-json.js";
import { extractJsonArray, targetArgs } from "./wrangler-json.js";

/** The longest part of an address between two dots. The alias and the app share it. */
const MAX_LABEL = 63;
const PREVIEW_URL = /Version Preview (Alias )?URL:\s*(https:\/\/[^\s"'<>]+)/g;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The commands of Wrangler that change a Worker. */
export const cloudflareChanges: DeployChanges = {
  keeps: "Data in KV, D1, R2, queues and Durable Objects, and the secrets, stay as they are now.",

  aliasOf(branch, target, environment) {
    const clean = branch
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^[^a-z]+|-+$/g, "");
    const room = MAX_LABEL - [target.app, environment].filter(Boolean).join("-").length - 1;
    if (clean.length <= room) {
      return clean || null;
    }
    // Two long branches with the same start must not share an address.
    const hash = createHash("sha256").update(branch).digest("hex").slice(0, 6);
    const start = clean.slice(0, Math.max(0, room - hash.length - 1)).replace(/-+$/, "");
    return start ? `${start}-${hash}` : null;
  },

  previewCommand: (target, { environment, alias, message }) => [
    ...([
      "wrangler",
      "versions",
      "upload",
      "--preview-alias",
      alias,
      "--message",
      message,
    ] as const),
    ...targetArgs(target, environment),
  ],

  parsePreview(output) {
    const found = [...output.matchAll(PREVIEW_URL)];
    return (found.find(([, alias]) => alias) ?? found[0])?.[2] ?? null;
  },

  deployCommand: (target, { environment, message }) => [
    // Strict: a change that somebody made on the website is not overwritten.
    ...(["wrangler", "deploy", "--strict", "--message", message] as const),
    ...targetArgs(target, environment),
  ],

  historyCommand: (target, environment) => [
    ...(["wrangler", "deployments", "list", "--json"] as const),
    ...targetArgs(target, environment),
  ],

  parseHistory(output) {
    const items = extractJsonArray(output);
    if (!items) {
      throw new CliError("Wrangler gave an unknown answer about the earlier deployments.");
    }
    const history = items
      .filter(isRecord)
      .sort((a, b) => text(b.created_on).localeCompare(text(a.created_on)))
      .map(({ versions }) =>
        (Array.isArray(versions) ? versions : [])
          .filter(isRecord)
          .map(({ version_id: id }) => text(id))
          .filter(Boolean),
      );
    const current = history[0] ?? [];
    const earlier = history.find(
      (ids) => ids.length === 1 && ids[0] !== undefined && !current.includes(ids[0]),
    );
    return { current, previous: earlier?.[0] ?? null };
  },

  rollbackCommand: (target, { environment, version, message }) => [
    ...(["wrangler", "rollback", version, "--message", message, "--yes"] as const),
    ...targetArgs(target, environment),
  ],

  secretsCommand: (target, environment) => [
    ...(["wrangler", "secret", "list", "--format", "json"] as const),
    ...targetArgs(target, environment),
  ],

  parseSecrets(output) {
    const items = extractJsonArray(output);
    if (!items) {
      // The output is not shown, because nobody knows what is in it.
      throw new CliError("Wrangler gave an unknown answer about the secrets.");
    }
    return items
      .filter(isRecord)
      .map(({ name }) => text(name))
      .filter(Boolean)
      .sort();
  },

  setSecretCommand: (target, name, environment) => [
    ...(["wrangler", "secret", "put", name] as const),
    ...targetArgs(target, environment),
  ],
};
