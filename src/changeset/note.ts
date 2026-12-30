// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { ChangesetRequest, NoteSection } from "../types/index.js";
import { anchor } from "./changelog.js";

/** The lists of a changeset, in the order a reader wants them. */
export const SECTIONS: NoteSection[] = [
  { key: "added", emoji: "✨", title: "Added" },
  { key: "changed", emoji: "🔧", title: "Changed" },
  { key: "fixed", emoji: "🐛", title: "Fixed" },
  { key: "removed", emoji: "🗑️", title: "Removed" },
  { key: "note", emoji: "📌", title: "Good to know" },
];
const BUMP_EMOJI: Record<string, string> = { major: "💥", minor: "✨", patch: "🩹" };

const EMOJI = /^\p{Extended_Pictographic}/u;
const withEmoji = (text: string, emoji: string): string =>
  EMOJI.test(text.trim()) ? text.trim() : `${emoji} ${text.trim()}`;

/** Writes the text of a changeset: a title, a table of contents, lists and maybe a diagram. */
export function buildNote(request: ChangesetRequest, diagram?: string): string {
  const parts = SECTIONS.flatMap(({ key, emoji, title }) => {
    const points = (request[key] ?? []).filter((point) => point.trim());
    const list = points.map((point) => `- ${withEmoji(point, emoji)}`).join("\n");
    return list ? [{ heading: `${emoji} ${title}`, body: list }] : [];
  });
  if (diagram) {
    const chart = diagram.trim().replace(/^```mermaid\n|\n```$/g, "");
    parts.push({ heading: "🔁 How it works", body: `\`\`\`mermaid\n${chart}\n\`\`\`` });
  }
  return [
    withEmoji(request.summary ?? "", BUMP_EMOJI[request.bump ?? ""] ?? "🩹"),
    parts.map(({ heading }) => `- [${heading}](#${anchor(heading)})`).join("\n"),
    ...parts.map(({ heading, body }) => `#### ${heading}\n\n${body}`),
  ].join("\n\n");
}

/** Says what a changeset lacks to look good in the changelog. */
export function noteProblems(text: string): string[] {
  const unix = text.replaceAll("\r\n", "\n");
  if (/^---\n+---\n/.test(unix)) {
    // An empty changeset names no package, so it never reaches a changelog.
    return [];
  }
  const body = unix
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/```[\s\S]*?```/g, "")
    .trim();
  const lines = body.split("\n");
  const headings = lines.filter((line) => /^#{1,6} /.test(line));
  const points = lines.filter(
    (line) => /^[-*+] /.test(line) && !/^[-*+] \[.+\]\(#.*\)$/.test(line),
  );
  const plain = (list: string[]): boolean =>
    list.some((line) => !EMOJI.test(line.replace(/^\S+\s+/, "")));
  return [
    ...(EMOJI.test(body) ? [] : ["the title needs an emoji"]),
    ...(points.length > 0 ? [] : ["it needs a list with the details"]),
    ...(plain(points) ? ["every point needs an emoji"] : []),
    ...(plain(headings) ? ["every heading needs an emoji"] : []),
  ];
}
