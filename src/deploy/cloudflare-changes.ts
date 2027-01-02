// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { CliError } from "../cli/cli-error.js";
import type { DeployChanges, DeployJob } from "../types/index.js";
import { isRecord } from "../util/read-json.js";
import { isProduction } from "./production.js";
import { extractJsonArray, targetArgs } from "./wrangler-json.js";

/** The longest part of an address between two dots. The alias and the app share it. */
const MAX_LABEL = 63;
const PREVIEW_URL = /Version Preview (Alias )?URL:\s*(https:\/\/[^\s"'<>]+)/g;
const VERSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const KEEPS =
  "Data in KV, D1, R2, queues and Durable Objects, and the secrets, stay as they are now.";
const UNCOMMITTED = "Files that are not committed are deployed too.";

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The name of a test address, made from the branch. */
function aliasOf({ branch, target, environment }: DeployJob): string {
  const clean = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+|-+$/g, "");
  const room = MAX_LABEL - [target.app, environment].filter(Boolean).join("-").length - 1;
  if (clean && clean.length <= room) {
    return clean;
  }
  // Two long branches with the same start must not share an address.
  const hash = createHash("sha256").update(branch).digest("hex").slice(0, 6);
  const start = clean.slice(0, Math.max(0, room - hash.length - 1)).replace(/-+$/, "");
  if (!start) {
    throw new CliError(`No test address can be made from the branch "${branch}".`);
  }
  return `${start}-${hash}`;
}

function needsConfig({ target }: DeployJob): void {
  if (!target.config) {
    throw new CliError(
      `The target of ${target.app} names no config file, so vk does not know what to upload. Add it with: vk deploy:init`,
    );
  }
}

/** The versions that run now, and the last one before them that ran alone. */
function historyOf({ target, environment, read }: DeployJob) {
  const items = extractJsonArray(
    read(["wrangler", "deployments", "list", "--json", ...targetArgs(target, environment)]),
  );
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
  return { current, previous: earlier?.[0] };
}

/** How Wrangler changes a Worker. */
export const cloudflareChanges: DeployChanges = {
  preview(job) {
    needsConfig(job);
    const { target, environment, message, label, hasChanges } = job;
    const alias = aliasOf(job);
    const usesLiveData = isProduction(environment);
    return {
      plan: `upload ${message} as a preview of ${label}`,
      notes: [
        ...(usesLiveData ? ["The preview uses the data and the secrets of production."] : []),
        ...(hasChanges ? [UNCOMMITTED] : []),
      ],
      command: [
        ...(["wrangler", "versions", "upload", "--preview-alias", alias] as const),
        ...["--message", message, ...targetArgs(target, environment)],
      ],
      usesLiveData,
      isQuiet: true,
      data: { alias },
      done(output) {
        const found = [...output.matchAll(PREVIEW_URL)];
        const url = (found.find(([, isAlias]) => isAlias) ?? found[0])?.[2] ?? null;
        return {
          data: { url },
          text: [url ?? "The preview is uploaded, but Wrangler gave no address for it."],
        };
      },
    };
  },

  removePreview() {
    throw new CliError(
      "A preview on Cloudflare is only an earlier upload. It costs nothing to keep.",
    );
  },

  run(job) {
    needsConfig(job);
    const { target, environment, message, label, hasChanges } = job;
    if (hasChanges && isProduction(environment)) {
      throw new CliError("Commit your changes first. Production only gets what is committed.");
    }
    return {
      plan: `deploy ${message} to ${label}`,
      notes: hasChanges ? [UNCOMMITTED] : [],
      command: [
        // Strict: a change that somebody made on the website is not overwritten.
        ...(["wrangler", "deploy", "--strict", "--message", message] as const),
        ...targetArgs(target, environment),
      ],
      data: {},
      done: () => ({ text: [`Deployed ${message} to ${label}.`] }),
    };
  },

  rollback(job, to) {
    const { target, environment, label } = job;
    if (to !== undefined && !VERSION.test(to)) {
      throw new CliError("--to needs the full id of a version. See them with: vk deploy:list");
    }
    const { current, previous } = historyOf(job);
    const version = to ?? previous;
    if (version === undefined) {
      throw new CliError(`${label} has no earlier version to go back to.`);
    }
    if (current.length === 1 && current[0] === version) {
      throw new CliError(`${label} already runs ${version}.`);
    }
    return {
      plan: `take ${label} back from ${current.join(" and ") || "its version"} to ${version}`,
      notes: [`Only the code goes back. ${KEEPS}`],
      command: [
        ...(["wrangler", "rollback", version, "--message", "vk deploy rollback", "--yes"] as const),
        ...targetArgs(target, environment),
      ],
      data: { from: current, to: version },
      done: () => ({ text: [`${label} runs ${version} again. ${KEEPS}`] }),
    };
  },

  secrets: {
    listCommand: (target, environment) => [
      ...(["wrangler", "secret", "list", "--format", "json"] as const),
      ...targetArgs(target, environment),
    ],
    parse(output) {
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
    setCommand: (target, name, environment) => [
      ...(["wrangler", "secret", "put", name] as const),
      ...targetArgs(target, environment),
    ],
  },
};
