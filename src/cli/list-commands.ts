// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command, Option } from "commander";
import type { CommandInfo, CommandResult } from "../types/index.js";
import { collect } from "./collect.js";
import { kindOf } from "./command-kinds.js";

const describeOption = (option: Option): CommandInfo["options"][number] => ({
  flag: option.long ?? option.short ?? option.flags,
  flags: option.flags,
  description: option.description,
  takesValue: option.required || option.optional,
  isRequired: option.mandatory,
  isRepeatable: option.variadic || option.parseArg === collect,
  default: typeof option.defaultValue === "string" ? option.defaultValue : null,
});

/** Every command that does something, with what it takes. Groups such as `config` are left out. */
function describeCommands(group: Command, prefix = ""): CommandInfo[] {
  return group.commands.flatMap((command) => {
    const name = `${prefix}${command.name()}`;
    if (command.commands.length > 0) {
      return describeCommands(command, `${name} `);
    }
    return [
      {
        name,
        description: command.description(),
        kind: kindOf(name),
        arguments: command.registeredArguments.map((argument) => ({
          name: argument.name(),
          description: argument.description,
          isRequired: argument.required,
          isRepeatable: argument.variadic,
        })),
        options: command.options.filter(({ hidden }) => !hidden).map(describeOption),
      },
    ];
  });
}

/** `vk commands`: what other programs need to know to run `vk`. */
export function listCommands(program: Command): CommandResult {
  const commands = describeCommands(program);
  const width = Math.max(...commands.map(({ name }) => name.length));
  return {
    data: { commands },
    text: commands.map(({ name, description }) => `${name.padEnd(width)}  ${description}`),
  };
}
