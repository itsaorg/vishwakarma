// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { confirm, input, select } from "@inquirer/prompts";

// Prompts draw on stderr, so stdout only ever holds the result.
const target = { output: process.stderr };

/** Asks for a line of text. */
export function askText(message: string, fallback: string): Promise<string> {
  return input({ message, default: fallback }, target);
}

/** Asks a yes or no question. */
export function askConfirm(message: string): Promise<boolean> {
  return confirm({ message, default: true }, target);
}

/** Lets a person pick a command when `vk` runs without one. */
export function pickCommand(): Promise<string[]> {
  return select(
    {
      message: "What do you want to do?",
      choices: [
        { name: "Show this repo, its config and its mode", value: ["info"] },
        { name: "Check this machine and repo", value: ["doctor"] },
        { name: "Install the tools that are missing", value: ["machine", "install"] },
        { name: "Set up SSH and signed commits", value: ["machine", "ssh"] },
        { name: "Create devenv.json", value: ["config", "init"] },
        { name: "Check devenv.json", value: ["config", "validate"] },
        { name: "Add the devenv command", value: ["alias", "install"] },
        { name: "Show the help", value: ["--help"] },
      ],
    },
    target,
  );
}
