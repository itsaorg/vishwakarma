// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { z } from "zod";
import { CliError } from "../cli/cli-error.js";
import type { GithubRepo, LabelChange, LabelSpec } from "../types/index.js";
import { readJson } from "../util/read-json.js";
import { rest, restList } from "./client.js";

const labelsSchema = z.array(
  z.object({
    name: z.string().min(1),
    color: z.string().regex(/^[0-9a-f]{6}$/i),
    description: z.string().max(100).default(""),
    aliases: z.array(z.string()).default([]),
  }),
);
const currentSchema = z.object({
  name: z.string(),
  color: z.string(),
  description: z.string().nullable(),
});

/** Reads `.github/labels.json`. */
export function readLabels(root: string): LabelSpec[] {
  const file = path.join(root, ".github", "labels.json");
  const parsed = labelsSchema.safeParse(readJson(file));
  if (!parsed.success) {
    throw new CliError(`${file} is missing or not valid.`);
  }
  return parsed.data;
}

/** Lists what differs. Labels that are not in the file are never removed. */
export function planLabels(repo: GithubRepo, wanted: LabelSpec[], migrate: boolean): LabelChange[] {
  const current = new Map(
    restList(repo, `repos/${repo.owner}/${repo.repo}/labels?per_page=100`, currentSchema).map(
      (label) => [label.name.toLowerCase(), label],
    ),
  );
  const changes: LabelChange[] = [];
  for (const label of wanted) {
    const { name, color, description } = label;
    const old = migrate ? label.aliases.filter((alias) => current.has(alias.toLowerCase())) : [];
    const now = current.get(name.toLowerCase());
    if (now) {
      const same =
        now.name === name &&
        now.color.toLowerCase() === color.toLowerCase() &&
        (now.description ?? "") === description;
      if (!same) {
        changes.push({ action: "update", name, label });
      }
    } else {
      // Renaming keeps the issues, so the first old name simply becomes the new one.
      const from = old.shift();
      changes.push(
        from === undefined
          ? { action: "create", name, label }
          : { action: "rename", name, from, label },
      );
    }
    changes.push(...old.map((from): LabelChange => ({ action: "merge", name, from, label })));
  }
  return changes;
}

/** Makes one change. A merge moves every issue before it removes the old label. */
export function applyLabel(repo: GithubRepo, { action, name, from, label }: LabelChange): void {
  const base = `repos/${repo.owner}/${repo.repo}`;
  const { color, description } = label;
  if (action === "create") {
    rest(repo, "POST", `${base}/labels`, { name, color, description });
  } else if (action !== "merge") {
    const target = encodeURIComponent(from ?? name);
    rest(repo, "PATCH", `${base}/labels/${target}`, { new_name: name, color, description });
  } else {
    const old = encodeURIComponent(from ?? "");
    const url = `${base}/issues?state=all&per_page=100&labels=${old}`;
    for (const { number } of restList(repo, url, z.object({ number: z.int() }))) {
      rest(repo, "POST", `${base}/issues/${String(number)}/labels`, { labels: [name] });
    }
    rest(repo, "DELETE", `${base}/labels/${old}`);
  }
}
