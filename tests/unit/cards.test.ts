// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { vk, type Server } from "../fake-github.js";

const LIST = "gh:issue:list";
const files = { ".vishwakarma/vk.json": { name: "a", github: { project: 1 } } };

/** A card the way `--jq` of the list leaves it. */
const item = (number: number, fields: Record<string, string> = {}, repo = "app") => ({
  number,
  title: `Card ${String(number)}`,
  url: `https://x/${String(number)}`,
  repo: `https://api.github.com/repos/acme/${repo}`,
  labels: [],
  assignees: [],
  fields,
});

/** A board with some pages. It answers 304 to an ETag that is still right. */
function board(pages: object[][], type = "Organization") {
  const asked: string[] = [];
  const state = { pages, version: 1 };
  const server: Server = (call) => {
    asked.push(call);
    if (call === "GET users/acme") return { type };
    if (call.includes("/fields?")) {
      return [
        { id: 7, name: "Status" },
        { id: 8, name: "Title" },
        { id: 9, name: "Role" },
      ];
    }
    const at = Number(/&after=c(\d+)/.exec(call)?.[1] ?? 0);
    const link = state.pages[at + 1]
      ? `Link: <https://api.github.com/organizations/1/x?per_page=100&after=c${String(at + 1)}>; rel="next"\r\n`
      : "";
    const head = `HTTP/2.0 200 OK\r\nEtag: W/"${String(at)}-${String(state.version)}"\r\n${link}\r\n`;
    return { code: 0, stdout: `${head}${JSON.stringify(state.pages[at])}` };
  };
  return { server, asked, state };
}

/** Answers like GitHub does when the ETag of the request is still right. */
const unchanged: Server = () => ({
  code: 1,
  stdout: 'HTTP/2.0 304 Not Modified\r\nEtag: W/"0-1"\r\n\r\n',
  stderr: "unexpected end of JSON input",
});

describe("gh:issue:list", () => {
  it("lists every repo and page, the most urgent card first", async () => {
    const { server, asked } = board([
      [item(3), item(2, { Status: "🚦 Ready", Priority: "🟢 Low" }, "web")],
      [item(1, { Priority: "🔥 High", Role: "🔨 role:shilpi", Agent: "🤖 agent:claude" })],
    ]);
    const { data, writes } = await vk([LIST], server, files);
    expect(data.cards).toMatchObject([
      { number: 1, repo: "acme/app", priority: "high", role: "shilpi", agent: "claude" },
      { number: 2, repo: "acme/web", priority: "low", status: "ready" },
      { number: 3, priority: null, status: "backlog" },
    ]);
    expect(writes).toEqual([]);
    expect(asked.at(-1)).toBe(
      "GET orgs/acme/projectsV2/1/items?per_page=100&q=is%3Aissue%20is%3Aopen&fields=7,9&after=c1",
    );
  });

  it("lists only the cards of one person, whatever the case of the login", async () => {
    const mine = { ...item(1), assignees: ["Ana"] };
    const { server } = board([[mine, item(2), { ...item(3), assignees: ["bo", "ana"] }]]);
    const withMe: Server = (call, body) =>
      call === "GET user" ? { login: "ana" } : server(call, body);
    for (const login of ["@me", "ANA"]) {
      const { data } = await vk([LIST, "--assignee", login], withMe, files);
      expect(data.cards).toMatchObject([{ number: 1 }, { number: 3 }]);
    }
    const wrong = await vk([LIST, "--assignee", "a b"], withMe, files);
    expect(wrong.data.error?.message).toMatch(/not a login/);
    expect((await vk([LIST, "--assignee", ""], withMe, files)).code).toBe(1);
  });

  it("filters, and reads closed issues only for done", async () => {
    const cards = [
      item(1, { Status: "🚦 Ready", Role: "🔨 role:shilpi" }),
      item(2, { Status: "🚦 Ready" }, "web"),
      item(3, { Agent: "🤖 agent:agy" }),
    ];
    const numbers = async (...args: string[]) => {
      const { data } = await vk([LIST, ...args], board([cards]).server, files);
      return (data.cards as { number: number }[]).map(({ number }) => number);
    };
    expect(await numbers("--status", "ready")).toEqual([1, 2]);
    expect(await numbers("--status", "ready", "--role", "shilpi")).toEqual([1]);
    expect(await numbers("--agent", "agy")).toEqual([3]);
    expect(await numbers("--repo", "web")).toEqual([2]);
    expect(await numbers("--repo", "acme/app")).toEqual([1, 3]);
    const done = board([[item(4, { Status: "✅ Done" })]], "User");
    expect((await vk([LIST, "--status", "done"], done.server, files)).data.cards).toHaveLength(1);
    expect(done.asked.at(-1)).toMatch(/^GET users\/acme\/.*is%3Aclosed/);
    expect((await vk([LIST, "--status", "soon"], none, files)).code).toBe(1);
  });

  it("asks only for the pages when nothing changed", async () => {
    const { server, state } = board([[item(1)], [item(2)]]);
    const { etag } = (await vk([LIST], server, files)).data;
    const args = [LIST, "--if-changed", String(etag)];
    const asked: string[] = [];
    const same = await vk(args, (call, body) => (asked.push(call), unchanged(call, body)), files);
    expect([same.code, same.data]).toMatchObject([0, { changed: false, etag }]);
    expect(same.data.cards).toBeUndefined();
    expect(asked).toHaveLength(2);
    expect(asked.every((call) => call.includes("/items?"))).toBe(true);
    state.version = 2;
    const later = await vk(args, server, files);
    expect(later.data.cards).toHaveLength(2);
    expect(later.data.etag).not.toBe(etag);
  });

  it("reads again for the ETag of another list, and refuses one it did not make", async () => {
    const { server } = board([[item(1)]]);
    const { etag } = (await vk([LIST], server, files)).data;
    const other = [LIST, "--status", "done", "--if-changed", String(etag)];
    expect((await vk(other, server, files)).data.changed).toBe(true);
    const bad = await vk([LIST, "--if-changed", "abc"], server, files);
    expect(bad.data.error?.message).toMatch(/etag of an earlier/);
  });

  it("gives no ETag for a full last page, which could hide a new card", async () => {
    const full = board([Array.from({ length: 100 }, (_, index) => item(index + 1))]);
    expect((await vk([LIST], full.server, files)).data.etag).toBeNull();
  });

  it("finds the board by its title, and reports what goes wrong", async () => {
    const lost: Server = (call) =>
      call.startsWith("graphql")
        ? {
            data: {
              repositoryOwner: { __typename: "User", id: "U", projectsV2: { nodes: [] } },
            },
          }
        : { type: "User" };
    expect((await vk([LIST], lost)).data.error?.message).toMatch(/has no board/);
    const { server } = board([[item(1)]]);
    const broken: Server = (call, body) =>
      call.includes("/items?") ? { code: 1, stderr: "HTTP 502" } : server(call, body);
    expect((await vk([LIST], broken, files)).data.error?.message).toMatch(/HTTP 502/);
  });
});

const none: Server = () => undefined;

describe("gh:issue:view", () => {
  const issue = (number: number) => ({
    title: "One",
    url: "https://x/5",
    body: "Text",
    labels: { nodes: [{ name: "bug" }] },
    assignees: { nodes: [{ login: "ana" }] },
    projectItems: {
      nodes: [
        {
          project: { number },
          status: { name: "🚧 In Progress" },
          priority: null,
          size: { name: "M" },
          role: {},
          agent: { name: "🤖 agent:agy" },
        },
      ],
    },
  });
  const server =
    (found: object | null, asked: unknown[] = []): Server =>
    (call, body) => {
      asked.push(body.variables ?? call);
      return call.startsWith("graphql")
        ? { data: { repository: { issue: found } } }
        : [
            {
              id: 1,
              body: "<!-- vk-claim agent=agy id=1 -->",
              author_association: "OWNER",
              created_at: "2026-12-30T10:00:00Z",
              updated_at: "2026-12-30T10:00:00Z",
            },
          ];
    };

  it("shows a card, its text and who claimed it, also from another repo", async () => {
    const asked: unknown[] = [];
    const { data } = await vk(["gh:issue:view", "5"], server(issue(1), asked), files);
    expect(data.card).toEqual({
      repo: "acme/app",
      number: 5,
      title: "One",
      url: "https://x/5",
      status: "in-progress",
      priority: null,
      size: "M",
      role: null,
      agent: "agy",
      labels: ["bug"],
      assignees: ["ana"],
      body: "Text",
      claimedBy: "agy",
      claim: {
        id: "1",
        agent: "agy",
        device: null,
        lease: null,
        claimedAt: "2026-12-30T10:00:00.000Z",
        seenAt: "2026-12-30T10:00:00.000Z",
        expiresAt: null,
        expired: false,
      },
    });
    await vk(["gh:issue:view", "5", "--repo", "web"], server(issue(1), asked), files);
    expect(asked).toContainEqual({ owner: "acme", name: "web", number: 5 });
    expect(asked.at(-1)).toMatch(/repos\/acme\/web\/issues\/5\/comments/);
  });

  it("says why it cannot show a card", async () => {
    const message = async (args: string[], found: object | null) =>
      (await vk(["gh:issue:view", ...args], server(found), files)).data.error?.message;
    expect(await message(["5"], issue(2))).toMatch(/not on the board/);
    expect(await message(["5"], null)).toMatch(/no issue 5/);
    expect(await message(["5", "--repo", "a/b"], null)).toMatch(/Leave the owner out/);
  });
});

describe("cards in .agents/tasks.json", () => {
  const tasks = [
    { id: 1, title: "One", priority: "Low", body: "Text", agent: "agy", status: "in-progress" },
    { id: 2, title: "Two", priority: "🔥 High", labels: ["bug"] },
    { id: 3, title: "Three", status: "done" },
  ];
  const local = {
    ".vishwakarma/vk.json": { name: "a", github: { mode: "local-only" } },
    ".agents/tasks.json": { tasks },
  };

  it("lists and shows them in the same shape", async () => {
    const { data } = await vk([LIST], none, local);
    expect(data).toMatchObject({ changed: true, etag: null });
    expect(data.cards).toMatchObject([
      { number: 2, repo: null, url: null, status: "ready", priority: "high", labels: ["bug"] },
      { number: 1, status: "in-progress", agent: "agy", size: null, assignees: [] },
    ]);
    const done = await vk([LIST, "--status", "done"], none, local);
    expect(done.data.cards).toMatchObject([{ number: 3 }]);
    const one = await vk(["gh:issue:view", "1"], none, local);
    expect(one.data.card).toMatchObject({ body: "Text", claimedBy: "agy" });
    expect((await vk(["gh:issue:view", "9"], none, local)).code).toBe(1);
  });
});
