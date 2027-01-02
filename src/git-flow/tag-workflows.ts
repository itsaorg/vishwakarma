// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** The workflows of a repo that start when a tag is pushed, such as the one for a release. */
export function tagWorkflows(root: string): string[] {
  const folder = path.join(root, ".github", "workflows");
  return existsSync(folder)
    ? readdirSync(folder).filter(
        (file) =>
          /\.ya?ml$/.test(file) &&
          /^ {2,}tags:/m.test(readFileSync(path.join(folder, file), "utf8")),
      )
    : [];
}
