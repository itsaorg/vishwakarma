// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { CliError } from "../cli/cli-error.js";
import type { DownloadRequest } from "../types/index.js";
import { assertSpace, freeBytes, MIN_FREE_BYTES } from "./disk.js";
import { fetchHttps } from "./fetch-https.js";

/**
 * Downloads one file, checks its SHA-256 and only then puts it in place.
 * A partial or wrong file is always removed.
 */
export async function downloadVerified(
  request: DownloadRequest,
  folder: string,
  fetcher: typeof fetch,
  free = freeBytes(folder),
): Promise<string> {
  if (!/^[a-f0-9]{64}$/i.test(request.sha256)) {
    throw new CliError(`${request.name} has no valid SHA-256 checksum, so it was not downloaded.`);
  }
  if (path.basename(request.name) !== request.name || /^\.*$/.test(request.name)) {
    throw new CliError(`"${request.name}" is not a plain file name.`);
  }
  assertSpace(0, folder, free);
  const response = await fetchHttps(request.url, fetcher);
  if (!response.body) {
    throw new CliError(`${request.url} sent no content.`);
  }
  assertSpace(Number(response.headers.get("content-length") ?? 0), folder, free);

  mkdirSync(folder, { recursive: true });
  const target = path.join(folder, request.name);
  const partial = path.join(folder, `.${request.name}.${String(process.pid)}.partial`);
  const hash = createHash("sha256");
  let size = 0;
  try {
    const file = await open(partial, "w", 0o755);
    try {
      for await (const chunk of response.body as ReadableStream<Uint8Array>) {
        size += chunk.byteLength;
        // The server may send more than it announced.
        if (free - size < MIN_FREE_BYTES) {
          assertSpace(size, folder, free);
        }
        hash.update(chunk);
        await file.write(chunk);
      }
    } finally {
      await file.close();
    }
    const actual = hash.digest("hex");
    if (actual !== request.sha256.toLowerCase()) {
      throw new CliError(
        `${request.name} has the wrong checksum and was removed. Expected ${request.sha256.toLowerCase()}, got ${actual}.`,
      );
    }
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  return target;
}
