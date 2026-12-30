// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Collects an option that can be given more than once. */
export const collect = (value: string, all: string[] = []): string[] => [...all, value];
