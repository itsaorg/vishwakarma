// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import type { ShellCommand } from "../types/index.js";

/** Words that can stand before a command. */
const LEADING = new Set(["if", "then", "else", "elif", "do", "while", "until", "time", "!", "&"]);

/** Takes out the text of here-documents and here-strings, because nothing in it runs. */
const withoutBlocks = (text: string): string =>
  text
    .replace(/<<-?\s*(["']?)([A-Za-z_]\w*)\1([^\n]*)\n[\s\S]*?(?:^\s*\2\s*$|(?![\s\S]))/gm, "$3")
    .replace(/@(["'])\r?\n[\s\S]*?\r?\n\1@/g, "'text'");

/** Splits a line into its commands, or returns null when it is not complete. */
function split(text: string, escape: string): string[][] | null {
  const commands: string[][] = [[]];
  let word: string | null = null;
  let quote = "";
  const endWord = () => {
    if (word !== null) commands.at(-1)?.push(word);
    word = null;
  };
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (quote) {
      if (char === quote) {
        quote = "";
      } else if (char === escape && quote === '"' && /["$`\\]/.test(text.charAt(at + 1))) {
        at += 1;
        word = `${word ?? ""}${text.charAt(at)}`;
      } else {
        word = `${word ?? ""}${char}`;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
      word ??= "";
    } else if (char === escape) {
      at += 1;
      // An escaped line break joins two lines.
      if (!/[\r\n]/.test(text.charAt(at))) word = `${word ?? ""}${text.charAt(at)}`;
    } else if (/[;&|\n(){}]/.test(char)) {
      endWord();
      commands.push([]);
    } else if (/\s/.test(char)) {
      endWord();
    } else if (char === "#" && word === null) {
      const end = text.indexOf("\n", at);
      at = end < 0 ? text.length : end - 1;
    } else {
      word = `${word ?? ""}${char}`;
    }
  }
  endWord();
  return quote ? null : commands;
}

/**
 * Reads the commands in a line of a shell, with the folder that each of them runs in. What it
 * cannot read for sure is left out, so it runs as it is.
 */
export function readLine(text: string, cwd: string, isPowerShell: boolean): ShellCommand[] {
  let folder: string | null = cwd;
  const found: ShellCommand[] = [];
  for (const words of split(withoutBlocks(text), isPowerShell ? "`" : "\\") ?? []) {
    const start = words.findIndex((word) => !LEADING.has(word) && !/^\w+=/.test(word));
    const [name = "", ...args] = start < 0 ? [] : words.slice(start);
    if (/^(?:cd|chdir|pushd|sl|set-location)$/i.test(name)) {
      const target = args.find((arg) => !/^-(?:-|\w+)$/.test(arg));
      // Only a plain path is known here. Git Bash writes C:/work as /c/work.
      folder =
        folder === null || target === undefined || /[$~*?`]/.test(target)
          ? null
          : path.resolve(
              folder,
              process.platform === "win32" ? target.replace(/^\/([a-z])(?=\/|$)/i, "$1:/") : target,
            );
    } else if (name === "popd" || name === "pop-location") {
      folder = null;
    } else if (name && folder !== null) {
      found.push({ words: [name, ...args], cwd: folder });
    }
  }
  return found;
}
