// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Process exit codes shared by every command. */
export const ExitCode = {
  success: 0,
  error: 1,
  /** Stopped by a policy or a lock, for example a card another agent claimed. */
  blocked: 2,
} as const;
