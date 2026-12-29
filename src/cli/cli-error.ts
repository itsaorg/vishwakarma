// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { ExitCode } from "./exit-code.js";

/** An expected failure with a message for people and an exit code for scripts. */
export class CliError extends Error {
  readonly exitCode: 1 | 2;

  constructor(message: string, exitCode: 1 | 2 = ExitCode.error) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}
