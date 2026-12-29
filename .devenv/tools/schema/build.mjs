#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Writes `schema/devenv.schema.json` from the zod schema in `dist/`.
 *
 * HOW TO RUN:
 *   npm run schema:build
 *
 * @module schema-build
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { boxBanner, boxDone, logOk, repoRoot } from "../../lib/tool-lib.mjs";

boxBanner("📐 schema build");
const entry = pathToFileURL(path.join(repoRoot, "dist", "index.js")).href;
const { buildJsonSchema } = await import(entry);
const file = path.join(repoRoot, "schema", "devenv.schema.json");
mkdirSync(path.dirname(file), { recursive: true });
writeFileSync(file, `${JSON.stringify(buildJsonSchema(), null, 2)}\n`);
logOk(`Wrote ${file}`);
boxDone("schema build");
