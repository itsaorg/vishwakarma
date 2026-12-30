// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { anchor, prettifyChangelog, releaseNotes } from "../../src/changeset/changelog.js";
import { buildNote, noteProblems } from "../../src/changeset/note.js";
import { changesetAdd } from "../../src/commands/changeset.js";
import { fakeContext, tempTree } from "../helpers.js";

describe("a changeset", () => {
  it("has a title, a table of contents, lists and a diagram", () => {
    const request = {
      bump: "patch",
      summary: " Fix it ",
      fixed: ["One", "🚑 Two", " "],
      note: ["x"],
    };
    const note = buildNote(request, "```mermaid\nflowchart LR\n    A --> B\n```\n");
    expect(note).toBe(
      [
        "🩹 Fix it",
        "",
        "- [🐛 Fixed](#-fixed)",
        "- [📌 Good to know](#-good-to-know)",
        "- [🔁 How it works](#-how-it-works)",
        "",
        "#### 🐛 Fixed",
        "",
        "- 🐛 One",
        "- 🚑 Two",
        "",
        "#### 📌 Good to know",
        "",
        "- 📌 x",
        "",
        "#### 🔁 How it works",
        "",
        "```mermaid\nflowchart LR\n    A --> B\n```",
      ].join("\n"),
    );
    expect(noteProblems(note)).toEqual([]);
  });

  it("says what is missing", () => {
    expect(noteProblems('---\n"a": patch\n---\n\nplain\n')).toHaveLength(2);
    expect(noteProblems("🩹 A\r\n\r\n- [B](#b)\r\n\r\n```\n- x\n```\r\n")).toEqual([
      "it needs a list with the details",
    ]);
    expect(noteProblems("---\n---\n")).toEqual([]);
    expect(noteProblems("🩹 A\n\n#### B\n\n- c\n")).toEqual([
      "every point needs an emoji",
      "every heading needs an emoji",
    ]);
  });

  it("asks for its parts", async () => {
    const root = tempTree({ ".changeset/config.json": {}, "package.json": { name: "app" } });
    const answers = ["minor", "Add a login", "A form", "", "", "The page", "", "", ""];
    const context = fakeContext({
      cwd: root,
      interactive: true,
      exec: (_file, args) => ({
        code: 0,
        stdout: args[0] === "branch" ? "feature/x\n" : root,
        stderr: "",
      }),
    });
    const options = { yes: false, json: false, dryRun: true, verbose: false };
    const ask = () => Promise.resolve(answers.shift() ?? "");
    const { data } = await changesetAdd({}, context, options, ask);
    expect(data.bump).toBe("minor");
    expect(data.note).toMatch(/^✨ Add a login[\s\S]*- ✨ A form[\s\S]*- 🐛 The page$/);
    expect(answers).toEqual([]);
  });
});

describe("the changelog", () => {
  it("makes anchors like GitHub", () => {
    expect(anchor("✨ Added")).toBe("-added");
    expect(anchor("What's `new`, now?")).toBe("whats-new-now");
  });

  it("gives the text of one version, without its table of contents", () => {
    const code = "```md\n## 1.0.0\n- [A](#a)\n```";
    const text = `# app\n\n## 1.1.0\n\n- x: ✨ A\n\n  - [B](#b)\n\n  #### B\n\n${code}\n\n## 1.0.0\n\nold\n`;
    expect(releaseNotes(text, "1.1.0")).toBe(`- x: ✨ A\n\n  #### B\n\n${code}`);
    expect(releaseNotes(text, "1.0.0")).toBe("old");
    expect(releaseNotes(text, "1.1")).toBeNull();
  });

  it("gets emojis, and links that lead to their own section", () => {
    const entry = (title: string) =>
      `- abc: ✨ ${title}\n\n  - [Lost](#lost)\n  - [✨ Added](#-added)\n\n  #### ✨ Added\n  - ✨ x`;
    const code = "  ```md\n  #### ✨ Added\n  ```";
    const before = `# app\n\n## 2.0.0\n\n### Major Changes\n\n${entry("a")}\n\n${code}\n\n${entry("b")}\n\n## 1.0.0\n\n### Minor Changes\n\n${entry("c")}\n`;
    const after = prettifyChangelog(before);
    expect(after.match(/^### .*$/gm)).toEqual(["### 💥 Major Changes", "### ✨ Minor Changes"]);
    expect(after.match(/\(#-added.*\)/g)).toEqual(["(#-added)", "(#-added-1)", "(#-added-2)"]);
    expect(after.match(/\(#lost\)/g)).toHaveLength(3);
    expect(prettifyChangelog(after)).toBe(after);
  });
});
