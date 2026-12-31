// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { vk, type Server } from "../fake-github.js";

const SEED = ["gh:issue:seed", "--dir", "issues"];
const file = (meta: object, body = "Text") => `---\n${JSON.stringify(meta)}\n---\n\n${body}\n`;
const files = {
  ".github/project.json": { title: "Work", template: false, fields: [], views: [] },
  "issues/1.md": file({
    title: "One",
    labels: ["bug"],
    assignees: ["ana"],
    milestone: "v1",
    fields: { Status: "Ready", Size: "S" },
  }),
  "issues/10.md": file({ title: "Ten" }),
  "issues/2.md": file({ title: "Two" }).replace(/\n/g, "\r\n"),
  "issues/notes.txt": "not an issue",
};

/** A repo with some issues, and a board on which `taken` fields already have a value. */
function github(existing: string[] = [], taken: string[] = []) {
  const issues = existing.map((title, index) => ({
    number: index + 1,
    title,
    url: `https://x/issues/${String(index + 1)}`,
    id: `I${String(index + 1)}`,
  }));
  const calls: { call: string; body: Record<string, unknown> }[] = [];
  const server: Server = (call, body) => {
    calls.push({ call, body });
    if (call.includes("repositoryOwner")) {
      const select = (name: string, ...options: string[]) => ({
        id: name,
        name,
        options: options.map((option) => ({ id: `${name}-${option}`, name: option })),
      });
      const board = { id: "P", number: 1, title: "Work", url: "https://x/1", template: false };
      const fields = { nodes: [select("Status", "Ready", "Done"), select("Size", "S")] };
      const nodes = [{ ...board, views: { nodes: [] }, fields }];
      return {
        data: { repositoryOwner: { __typename: "Organization", id: "O", projectsV2: { nodes } } },
      };
    }
    if (call.includes("addProjectV2ItemById")) {
      const nodes = [{}, ...taken.map((id) => ({ field: { id } }))];
      return {
        data: { addProjectV2ItemById: { item: { id: "item", fieldValues: { nodes } } } },
      };
    }
    if (call.startsWith("graphql mutation")) return { data: {} };
    if (call.includes("/labels")) return [{ name: "bug" }];
    if (call.includes("/milestones")) return [{ number: 1, title: "v1" }];
    if (call.startsWith("issue list")) return issues;
    if (call.startsWith("issue view")) return issues[Number(call.split(" ")[2]) - 1];
    if (call.startsWith("issue create")) {
      const number = issues.length + 1;
      const title = /--title (\w+)/.exec(call)?.[1] ?? "";
      const url = `https://x/issues/${String(number)}`;
      issues.push({ number, title, url, id: `I${String(number)}` });
      return { code: 0, stdout: `${url}\n` };
    }
    return undefined;
  };
  const set = () =>
    calls
      .filter(({ call }) => call.includes("updateProjectV2ItemFieldValue"))
      .map(({ body }) => (body.variables as { input: { value: object } }).input.value);
  return { server, calls, set };
}

describe("gh:issue:seed", () => {
  it("creates the issues in order, with their labels, people, milestone and fields", async () => {
    const { server, calls, set } = github();
    const { code, data } = await vk([...SEED, "--yes"], server, files);
    expect(code).toBe(0);
    expect(data.issues).toMatchObject([
      { title: "One", number: 1, reused: false },
      { title: "Two", number: 2, reused: false },
      { title: "Ten", number: 3, reused: false },
    ]);
    const created = calls.filter(({ call }) => call.startsWith("issue create"));
    expect(created[0]?.call).toMatch(/--label bug --assignee ana --milestone v1$/);
    expect(created[0]?.body).toEqual({ text: "Text" });
    expect(set()).toEqual([
      { singleSelectOptionId: "Status-Ready" },
      { singleSelectOptionId: "Size-S" },
    ]);
  });

  it("reuses issues with the same title, and fills in only empty fields", async () => {
    const { server, set } = github(["Two", "One"], ["Status"]);
    const { data } = await vk([...SEED, "--yes"], server, files);
    expect(data.issues).toMatchObject([
      { title: "One", number: 2, reused: true },
      { title: "Two", number: 1, reused: true },
      { title: "Ten", number: 3, reused: false },
    ]);
    expect(set()).toEqual([{ singleSelectOptionId: "Size-S" }]);
  });

  it("changes nothing with --dry-run, or without a yes", async () => {
    const dry = await vk([...SEED, "--dry-run"], github(["One"]).server, files);
    expect([dry.code, dry.writes]).toEqual([0, []]);
    expect(dry.data.issues).toMatchObject([
      { title: "One", number: 1, reused: true },
      { title: "Two", number: null },
      { title: "Ten", number: null },
    ]);
    const asked = await vk(SEED, github().server, files);
    expect([asked.code, asked.writes]).toEqual([1, []]);
  });

  it("checks every file before it creates the first issue", async () => {
    const broken = async (text: string) => {
      const extra = { ...files, "issues/3.md": text };
      const { code, writes, data } = await vk([...SEED, "--yes"], github().server, extra);
      expect([code, writes]).toEqual([1, []]);
      return data.error?.message;
    };
    expect(await broken("Text")).toMatch(/3\.md must start with JSON/);
    expect(await broken("---\n{\n---\nText")).toMatch(/3\.md has no valid JSON/);
    expect(await broken(file({ labels: [] }))).toMatch(/3\.md: title/);
    expect(await broken(file({ title: "T", label: "x" }))).toMatch(/3\.md.*label/);
    expect(await broken(file({ title: "T" }, ""))).toMatch(/3\.md has no text/);
    expect(await broken(file({ title: "One" }))).toMatch(/same title/);
    expect(await broken(file({ title: "T", labels: ["new"] }))).toMatch(/no label new/);
    expect(await broken(file({ title: "T", milestone: "v2" }))).toMatch(/no open milestone "v2"/);
    expect(await broken(file({ title: "T", fields: { Size: "XL" } }))).toMatch(
      /no Size "XL"\. Use S\./,
    );
    expect(await broken(file({ title: "T", fields: { Color: "red" } }))).toMatch(/no Color "red"/);
  });

  it("refuses a folder that is missing or has no issue files", async () => {
    const { server } = github();
    const missing = await vk(["gh:issue:seed", "--dir", "no"], server, files);
    expect(missing.data.error?.message).toMatch(/Could not read/);
    const empty = await vk(SEED, server, { "issues/a.txt": "" });
    expect(empty.data.error?.message).toMatch(/no \.md files/);
  });
});
