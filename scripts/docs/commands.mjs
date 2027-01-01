#!/usr/bin/env node
// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/**
 * Writes `docs/COMMANDS.md` from the commands in `dist/` and the examples in `docs/`.
 *
 * HOW TO RUN:
 *   npm run docs:build
 *
 * @module docs-commands
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const KINDS = {
  look: "👀 Only looks",
  change: "✏️ Changes something. Try it with `--dry-run` first",
  terminal: "⌨️ Needs a person in a terminal",
};

/** The example lines of a command in the shell blocks of a text. The longest name wins. */
function examplesOf(tool, commands, text) {
  const names = commands.map(({ name }) => name).sort((a, b) => b.length - a.length);
  const found = new Map(names.map((name) => [name, new Set()]));
  for (const [, block] of text.matchAll(/```bash\n([\s\S]*?)```/g)) {
    for (const line of block.split("\n")) {
      const name = names.find((item) => `${line} `.startsWith(`${tool} ${item} `));
      found.get(name)?.add(line);
    }
  }
  return found;
}

const cell = (text) => text.replaceAll("|", "\\|");

/** The line that shows what a command takes, such as `vk git:switch <branch>`. */
function usageOf(tool, { name, arguments: args, options }) {
  const words = args.map((item) => {
    const word = `${item.name}${item.isRepeatable ? "..." : ""}`;
    return item.isRequired ? `<${word}>` : `[${word}]`;
  });
  const needed = options.filter(({ isRequired }) => isRequired).map(({ flags }) => flags);
  const rest = options.length > needed.length ? ["[options]"] : [];
  return [tool, name, ...words, ...needed, ...rest].join(" ");
}

function section(tool, command, examples) {
  const { name, description, kind, arguments: args, options } = command;
  const rows = [
    ...args.map((item) => [
      `\`${item.name}\``,
      item.isRequired ? "Yes" : "No",
      `${item.description || "Required"}${item.isRepeatable ? ". Can be several" : ""}`,
    ]),
    ...options.map((item) => [
      `\`${item.flags}\``,
      item.isRequired ? "Yes" : "No",
      `${item.description}${item.default === null ? "" : `. Without it: \`${item.default}\``}`,
    ]),
  ];
  const table = [
    "| Takes | Needed | What it is |",
    "| --- | --- | --- |",
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ];
  return [
    `### ${tool} ${name}`,
    `${description}.`,
    KINDS[kind],
    `\`\`\`text\n${usageOf(tool, command)}\n\`\`\``,
    ...(rows.length > 0 ? [table.join("\n")] : []),
    ...(examples.length > 0 ? [`\`\`\`bash\n${examples.join("\n")}\n\`\`\``] : []),
  ].join("\n\n");
}

/** The anchor that GitHub gives a heading. */
const anchor = (heading) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .replaceAll(" ", "-");

/** The whole page. Commands stand in groups by the first word of their name. */
export function renderCommands(tool, commands, text) {
  const examples = examplesOf(tool, commands, text);
  const groups = Map.groupBy(commands, ({ name }) => {
    const words = name.split(/[ :]/);
    return words.length > 1 ? words[0] : "";
  });
  const rows = commands.map(
    ({ name, description }) =>
      `| [\`${tool} ${name}\`](#${anchor(`${tool} ${name}`)}) | ${cell(description)} |`,
  );
  return `${[
    `# 📚 Every ${tool} command`,
    "<!-- Written by `npm run docs:build`. Change the command or USAGE.md instead. -->",
    `New here? Start with the [step-by-step guide](GUIDE.md). [USAGE.md](USAGE.md) explains each topic. Every command also takes \`--yes\`, \`--json\`, \`--dry-run\`, \`--verbose\`, \`--quiet\` and \`--help\`.`,
    ["| Command | What it does |", "| --- | --- |", ...rows].join("\n"),
    ...[...groups].flatMap(([name, items]) => [
      `## ${name === "" ? "Basics" : name}`,
      ...items.map((command) => section(tool, command, [...examples.get(command.name)])),
    ]),
  ].join("\n\n")}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = path.join(import.meta.dirname, "..", "..");
  const { bin } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const tool = ["vk", "brk"].find((name) => name in bin);
  const main = path.join(root, "dist", "cli", "main.js");
  const answer = execFileSync(process.execPath, [main, "commands", "--json"], {
    cwd: root,
    encoding: "utf8",
  });
  const text = readFileSync(path.join(root, "docs", "USAGE.md"), "utf8");
  writeFileSync(
    path.join(root, "docs", "COMMANDS.md"),
    renderCommands(tool, JSON.parse(answer).commands, text),
  );
}
