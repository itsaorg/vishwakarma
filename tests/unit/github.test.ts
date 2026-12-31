// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertMove, parseStatus, STATUSES } from "../../src/board/status.js";
import type { CardStatus } from "../../src/types/index.js";
import { vk, type Server } from "../fake-github.js";
import { tempTree } from "../helpers.js";

const none: Server = () => undefined;

describe("tasks", () => {
  const files = { ".vishwakarma/vk.json": { name: "a", tasks: { check: ["one", "two"] } } };

  it("runs the commands of a task in order and stops at a failure", async () => {
    const ran: string[] = [];
    const shell = (command: string) => (ran.push(command), command === "one" ? 0 : 3);
    const failed = await vk(["check"], none, files, { shell });
    expect(failed.data.error?.message).toBe("two failed with exit code 3.");
    expect(ran).toEqual(["one", "two"]);
    expect((await vk(["check"], none, files)).code).toBe(0);
    const dry = await vk(["check", "--dry-run"], none, files, { shell });
    expect(dry.data.commands).toEqual(["one", "two"]);
    expect(ran).toHaveLength(2);
    const lost = await vk(["check"], none, files, { shell: () => null });
    expect(lost.data.error?.message).toMatch(/did not start/);
  });

  it("says which task is missing", async () => {
    expect((await vk(["build"], none, files)).data.error?.message).toMatch(/no build task/);
  });
});

describe("gh:codeowners", () => {
  const files = {
    ".vishwakarma/vk.json": {
      name: "a",
      github: { codeowners: { "*": ["@acme/core"], "/docs/": ["@me", "me@example.com"] } },
    },
  };

  it("writes the file once, and keeps one written by hand", async () => {
    const { root, data } = await vk(["gh:codeowners"], none, files);
    const file = path.join(root, ".github/CODEOWNERS");
    expect(data.changed).toBe(true);
    expect(readFileSync(file, "utf8")).toMatch(
      /^#.*\n\* @acme\/core\n\/docs\/ @me me@example.com\n$/,
    );
    expect((await vk(["gh:codeowners"], none, {}, { cwd: root })).data.changed).toBe(false);
    writeFileSync(file, "* @boss\n");
    expect((await vk(["gh:codeowners"], none, {}, { cwd: root })).code).toBe(2);
    expect(readFileSync(file, "utf8")).toBe("* @boss\n");
    const dry = await vk(["gh:codeowners", "--dry-run"], none, files);
    expect(existsSync(path.join(dry.root, ".github"))).toBe(false);
    expect((await vk(["gh:codeowners"], none)).data.error?.message).toMatch(
      /Add github\.codeowners/,
    );
  });

  it("refuses an owner that is not one", async () => {
    const bad = { ".vishwakarma/vk.json": { name: "a", github: { codeowners: { "*": ["me"] } } } };
    expect((await vk(["gh:codeowners"], none, bad)).data.error?.message).toMatch(/@org\/team/);
  });
});

describe("gh:label:sync", () => {
  const files = {
    ".github/labels.json": [
      {
        name: "✨ type:feature",
        color: "00ff00",
        description: "New",
        aliases: ["enhancement", "feat"],
      },
      { name: "bug", color: "ff0000", description: "Broken" },
      { name: "docs", color: "0000ff" },
    ],
  };
  const label = (name: string, color = "ffffff") => ({ name, color, description: null });
  const server =
    (labels: object[], log: string[] = []): Server =>
    (call, body) => {
      log.push(`${call} ${JSON.stringify(body)}`);
      if (call.startsWith("GET repos/acme/app/labels")) return labels;
      if (call.startsWith("GET repos/acme/app/issues")) return [{ number: 7 }, { number: 9 }];
      return {};
    };

  it("moves issues to the new label before it removes the old one", async () => {
    const labels = [label("✨ type:feature"), label("feat"), label("docs", "0000FF"), label("bug")];
    const { data, writes } = await vk(
      ["gh:label:sync", "--migrate", "--yes"],
      server(labels),
      files,
    );
    expect(data.changes).toMatchObject([
      { action: "update", name: "✨ type:feature" },
      { action: "merge", from: "feat" },
      { action: "update", name: "bug" },
    ]);
    expect(writes.slice(1, 4)).toEqual([
      "POST repos/acme/app/issues/7/labels",
      "POST repos/acme/app/issues/9/labels",
      "DELETE repos/acme/app/labels/feat",
    ]);
  });

  it("renames the first old label, which keeps its issues", async () => {
    const log: string[] = [];
    const labels = [label("enhancement"), label("mine")];
    const { writes } = await vk(
      ["gh:label:sync", "--migrate", "--yes"],
      server(labels, log),
      files,
    );
    expect(writes).toEqual([
      "PATCH repos/acme/app/labels/enhancement",
      "POST repos/acme/app/labels",
      "POST repos/acme/app/labels",
    ]);
    expect(log[1]).toContain('"new_name":"✨ type:feature"');
  });

  it("never removes a label without --migrate, and changes nothing with --dry-run", async () => {
    const labels = [label("enhancement")];
    const plain = await vk(["gh:label:sync", "--yes"], server(labels), files);
    expect(plain.writes.every((call) => call.startsWith("POST"))).toBe(true);
    const dry = await vk(["gh:label:sync", "--migrate", "--dry-run"], server(labels), files);
    expect(dry.writes).toEqual([]);
    expect((await vk(["gh:label:sync"], server(labels), files)).code).toBe(1);
    expect((await vk(["gh:label:sync"], none)).data.error?.message).toMatch(/labels\.json/);
  });
});

describe("the board state machine", () => {
  const ids = Object.keys(STATUSES) as CardStatus[];

  it("allows exactly the moves it lists", () => {
    for (const from of ids) {
      for (const to of ids) {
        const allowed = from === to || STATUSES[from].next.includes(to);
        const move = () => {
          assertMove(from, to);
        };
        if (allowed) expect(move).not.toThrow();
        else expect(move).toThrow(/cannot go from/);
      }
    }
    expect(STATUSES.backlog.next).not.toContain("in-progress");
    expect(ids.map((id) => parseStatus(STATUSES[id].label))).toEqual(ids);
    expect(() => parseStatus("later")).toThrow(/not a status/);
  });
});

describe("claims in .agents/tasks.json", () => {
  const files = {
    ".vishwakarma/vk.json": { name: "a", github: { mode: "local-only" } },
    ".agents/tasks.json": { note: "kept", tasks: [{ id: 1, title: "One", extra: true }] },
  };
  const read = (root: string) =>
    JSON.parse(readFileSync(path.join(root, ".agents/tasks.json"), "utf8")) as object;

  it("lets the first agent in, and the second back off with exit code 2", async () => {
    const first = await vk(
      ["gh:issue:claim", "1", "--agent", "claude", "--role", "shilpi"],
      none,
      files,
    );
    expect(first.code).toBe(0);
    expect(read(first.root)).toMatchObject({
      note: "kept",
      tasks: [{ status: "in-progress", agent: "claude", role: "shilpi", extra: true }],
    });
    const cwd = { cwd: first.root };
    expect((await vk(["gh:issue:claim", "1", "--agent", "agy"], none, {}, cwd)).code).toBe(2);
    expect((await vk(["gh:issue:move", "1", "--status", "done"], none, {}, cwd)).code).toBe(2);
    expect((await vk(["gh:issue:move", "1", "--status", "ready"], none, {}, cwd)).code).toBe(0);
    expect(read(first.root)).toMatchObject({ tasks: [{ status: "ready", agent: null }] });
  });

  it("renews, takes over and shows a claim with a lease", async () => {
    const root = tempTree({ ".git/HEAD": "", ...files });
    const cwd = { cwd: root };
    const run = (...args: string[]) => vk(args, none, {}, cwd);
    const file = path.join(root, ".agents/tasks.json");
    type Data = { tasks: { claim?: { id: string; seen: number } }[] };
    const task = () => (JSON.parse(readFileSync(file, "utf8")) as Data).tasks[0];
    const claim = ["gh:issue:claim", "1", "--agent"];
    await run(...claim, "claude", "--lease", "30", "--device", "laptop");
    const id = task()?.claim?.id ?? "";
    expect((await run("gh:issue:renew", "1", "--claim", id, "--dry-run")).code).toBe(0);
    expect((await run("gh:issue:renew", "1", "--claim", id)).code).toBe(0);
    expect((await run("gh:issue:renew", "1", "--claim", "x", "--dry-run")).code).toBe(2);
    expect((await run(...claim, "agy", "--take-over")).code).toBe(2);
    const text = readFileSync(file, "utf8");
    writeFileSync(file, text.replace(/"seen": \d+/, `"seen": ${String(Date.now() - 31 * 60_000)}`));
    const shown = await run("gh:issue:view", "1");
    expect(shown.data.card).toMatchObject({ claim: { device: "laptop", expired: true } });
    expect((await run(...claim, "agy", "--take-over", "--dry-run")).code).toBe(0);
    expect((await run(...claim, "agy", "--take-over")).code).toBe(0);
    expect((await run("gh:issue:renew", "1", "--claim", id)).code).toBe(2);
    const second = task()?.claim?.id ?? "";
    expect((await run("gh:issue:renew", "1", "--claim", second)).code).toBe(1);
    await run("gh:issue:move", "1", "--status", "ready");
    expect(task()).not.toHaveProperty("claim");
  });

  it("backs off while another agent holds the lock, and reports bad input", async () => {
    const locked = { ...files, ".agents/tasks.json.lock": "1" };
    const args = ["gh:issue:claim", "1", "--agent", "agy"];
    expect((await vk(args, none, locked)).code).toBe(2);
    expect((await vk([...args, "--dry-run"], none, files)).code).toBe(0);
    expect((await vk(["gh:issue:claim", "2", "--agent", "agy"], none, files)).code).toBe(1);
    expect((await vk(["gh:issue:claim", "x", "--agent", "agy"], none, files)).code).toBe(1);
    expect((await vk(["gh:issue:claim", "1", "--agent", "A B"], none, files)).code).toBe(1);
    const broken = { ...files, ".agents/tasks.json": "{" };
    expect((await vk(args, none, broken)).data.error?.message).toMatch(/not valid/);
  });
});

describe("a lock that was left behind", () => {
  const args = ["gh:issue:claim", "1", "--agent", "agy"];
  const files = {
    ".vishwakarma/vk.json": { name: "a", github: { mode: "local-only" } },
    ".agents/tasks.json": { tasks: [{ id: 1, title: "One" }] },
  };
  /** Claims a card while there is a lock from some seconds ago. */
  const claimPast = async (content: string, secondsAgo: number) => {
    const root = tempTree({ ".git/HEAD": "", ...files, ".agents/tasks.json.lock": content });
    const lock = path.join(root, ".agents/tasks.json.lock");
    const then = new Date(Date.now() - secondsAgo * 1000);
    utimesSync(lock, then, then);
    const { code } = await vk(args, none, {}, { cwd: root });
    return { code, left: readdirSync(path.join(root, ".agents")).sort() };
  };
  const gone = String(spawnSync(process.execPath, ["--version"]).pid);

  it("is cleared when its process is gone, or when it is old", async () => {
    const claimed = { code: 0, left: ["tasks.json"] };
    expect(await claimPast(gone, 10)).toEqual(claimed);
    expect(await claimPast(String(process.pid), 120)).toEqual(claimed);
    expect(await claimPast("", 120)).toEqual(claimed);
  });

  it("still blocks while it can be in use", async () => {
    const blocked = { code: 2, left: ["tasks.json", "tasks.json.lock"] };
    expect(await claimPast(String(process.pid), 10)).toEqual(blocked);
    expect(await claimPast(gone, 0)).toEqual(blocked);
    expect(await claimPast("", 10)).toEqual(blocked);
  });
});

describe("claims on GitHub", () => {
  /** One issue on a board, with comments that other agents may add at any time. */
  function github(status: string, race?: { agent: string; early: boolean }) {
    let next = 100;
    const comments: {
      id: number;
      body: string;
      author_association: string;
      created_at: string;
      updated_at: string;
    }[] = [];
    const state = { status, comments, fields: [] as unknown[] };
    const add = (body: string, author_association = "MEMBER", minutesAgo = 0) => {
      const id = next++;
      const created_at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
      comments.push({ id, body, author_association, created_at, updated_at: created_at });
      return id;
    };
    const select = (name: string, options: string[]) => ({
      id: name,
      name,
      options: options.map((option) => ({ id: option, name: option })),
    });
    const server: Server = (call, body) => {
      if (call.startsWith("graphql query")) {
        const item = {
          id: "item",
          project: {
            id: "project",
            number: 1,
            fields: {
              nodes: [
                {},
                select(
                  "Status",
                  Object.values(STATUSES).map(({ label }) => label),
                ),
                select("Agent", ["🤖 agent:claude"]),
                select("Role", ["🔨 role:shilpi"]),
              ],
            },
          },
          fieldValueByName: { name: state.status },
        };
        const labels = { nodes: [{ name: "🚦 status:ready" }] };
        return { data: { repository: { issue: { labels, projectItems: { nodes: [item] } } } } };
      }
      if (call.startsWith("graphql mutation")) {
        const { input } = body.variables as {
          input: { fieldId: string; value: { singleSelectOptionId: string } };
        };
        state.fields.push(input.value.singleSelectOptionId);
        if (input.fieldId === "Status") state.status = input.value.singleSelectOptionId;
        return { data: {} };
      }
      if (call.startsWith("GET repos/acme/app/issues/5/comments")) return [...comments];
      if (call === "POST repos/acme/app/issues/5/comments") {
        const claim = (agent: string) => `<!-- vk-claim agent=${agent} id=other -->`;
        if (race?.early) add(claim(race.agent));
        const id = add(String(body.body));
        if (race && !race.early) add(claim(race.agent));
        return comments.find((entry) => entry.id === id);
      }
      if (call.startsWith("PATCH repos/acme/app/issues/comments/")) {
        const found = comments.find(({ id }) => call.endsWith(String(id)));
        if (!found) return undefined;
        Object.assign(found, { body: String(body.body), updated_at: new Date().toISOString() });
        return found;
      }
      if (call.startsWith("DELETE repos/acme/app/issues/comments/")) {
        comments.splice(
          comments.findIndex(({ id }) => call.endsWith(String(id))),
          1,
        );
        return {};
      }
      if (call.startsWith("GET repos/acme/app/labels")) {
        return ["🚦 status:ready", "🚦 status:in-progress", "🔨 role:shilpi"].map((name) => ({
          name,
        }));
      }
      return call.startsWith("issue edit") ? {} : undefined;
    };
    return { server, state, add };
  }
  const args = ["gh:issue:claim", "5", "--agent", "claude", "--role", "shilpi"];

  it("claims a ready card with a comment, the board and the labels", async () => {
    const { server, state } = github(STATUSES.ready.label);
    const { code, writes } = await vk(args, server);
    expect(code).toBe(0);
    expect(state.comments[0]?.body).toMatch(/Claimed by `claude`[\s\S]*vk-claim agent=claude/);
    expect(state.fields).toEqual(["🚧 In Progress", "🤖 agent:claude", "🔨 role:shilpi"]);
    expect(writes.join("\n")).toMatch(/status:in-progress --remove-label 🚦 status:ready/);
    expect(writes.join("\n")).toMatch(/--add-assignee @me/);
  });

  it("backs off with exit code 2 and removes its comment when it was later", async () => {
    const { server, state } = github(STATUSES.ready.label, { agent: "agy", early: true });
    const { code, data } = await vk(args, server);
    expect(code).toBe(2);
    expect(data.error?.message).toMatch(/already claimed by agy/);
    expect(state.comments).toHaveLength(1);
    expect(state.fields).toEqual([]);
  });

  it("keeps the card when the other claim came later", async () => {
    const { server } = github(STATUSES.ready.label, { agent: "agy", early: false });
    expect((await vk(args, server)).code).toBe(0);
  });

  it("ignores claims from strangers and from before a release", async () => {
    const { server, add } = github(STATUSES.ready.label);
    add("<!-- vk-claim agent=agy id=1 -->");
    add("<!-- vk-release -->");
    add("<!-- vk-claim agent=evil id=2 -->", "NONE");
    expect((await vk(args, server)).code).toBe(0);
    const second = github(STATUSES.ready.label);
    second.add("<!-- vk-claim agent=agy id=1 -->");
    const { code, writes } = await vk(args, second.server);
    expect([code, writes]).toEqual([2, []]);
  });

  /** GitHub that stops answering for some calls once the claim comment is there. */
  function failing(broken: RegExp) {
    const { server, state, add } = github(STATUSES.ready.label);
    const flaky = { on: true };
    const answer: Server = (call, body) =>
      flaky.on && state.comments.length > 0 && broken.test(call) ? undefined : server(call, body);
    return { server: answer, state, add, flaky };
  }

  it("takes the claim back when GitHub fails halfway", async () => {
    for (const broken of [/^graphql mutation/, /^issue edit .*--add-label/, /--add-assignee/]) {
      const { server, state, flaky } = failing(broken);
      let failed = false;
      const once: Server = (call, body) => {
        const reply = server(call, body);
        if (reply === undefined) {
          failed = true;
          flaky.on = false;
        }
        return reply;
      };
      expect((await vk(args, once)).code).toBe(1);
      expect([failed, state.comments, state.status]).toEqual([true, [], STATUSES.ready.label]);
      expect((await vk(args, server)).code).toBe(0);
    }
  });

  it("never touches the card of the agent that won", async () => {
    const { server, state } = github(STATUSES.ready.label, { agent: "agy", early: true });
    let tries = 0;
    const flaky: Server = (call, body) => {
      if (call.startsWith("DELETE") && tries++ === 0) {
        state.status = STATUSES["in-progress"].label;
        return undefined;
      }
      return server(call, body);
    };
    expect((await vk(args, flaky)).code).toBe(1);
    expect(state.status).toBe(STATUSES["in-progress"].label);
    expect(state.comments.map(({ body }) => body)).toEqual([expect.stringContaining("agent=agy")]);
  });

  it("clears an old claim that never moved its card, and keeps a new one", async () => {
    const { server, state, flaky } = failing(/^(?:graphql|DELETE)/);
    expect((await vk(args, server)).code).toBe(1);
    expect(state.comments).toHaveLength(1);
    flaky.on = false;
    expect((await vk(args, server)).code).toBe(2);
    const [left] = state.comments;
    if (left) left.created_at = new Date(Date.now() - 11 * 60_000).toISOString();
    expect((await vk(args, server)).code).toBe(0);
    expect(state.comments).toHaveLength(1);
    expect(state.comments[0]).not.toBe(left);
  });

  const lease = [...args, "--lease", "30"];
  const takeOver = ["gh:issue:claim", "5", "--agent", "agy", "--take-over"];
  const renew = (id: string) => ["gh:issue:renew", "5", "--claim", id];
  /** Moves every comment into the past. */
  const age = ({ comments }: ReturnType<typeof github>["state"], minutes: number) => {
    for (const entry of comments) {
      entry.updated_at = new Date(Date.parse(entry.updated_at) - minutes * 60_000).toISOString();
      entry.created_at = new Date(Date.parse(entry.created_at) - minutes * 60_000).toISOString();
    }
  };
  const idOf = (data: object) => (data as { claim: { id: string } }).claim.id;

  it("renews a claim with a lease, and names the device without the computer", async () => {
    const { server, state } = github(STATUSES.ready.label);
    const home = tempTree();
    const { data } = await vk(lease, server, {}, { home });
    expect(data.claim).toMatchObject({ agent: "claude", lease: 30, expired: false });
    const device = readFileSync(path.join(home, ".vishwakarma/device"), "utf8").trim();
    expect(device).toMatch(/^device-[\da-f]{8}$/);
    expect(state.comments[0]?.body).toContain(`<!-- vk-lease device=${device} minutes=30`);
    age(state, 20);
    const renewed = await vk(renew(idOf(data)), server);
    expect([renewed.code, renewed.writes]).toEqual([
      0,
      [`PATCH repos/acme/app/issues/comments/${String(state.comments[0]?.id)}`],
    ]);
    expect(state.comments[0]?.body).toContain("renewed=1 -->");
    age(state, 20);
    expect((await vk(takeOver, server)).code).toBe(2);
    expect((await vk(renew("other"), server)).code).toBe(2);
    expect((await vk(renew("a b"), server)).code).toBe(1);
  });

  it("takes over a card only when its lease has ended, and tells the old agent", async () => {
    const { server, state } = github(STATUSES.ready.label);
    const { data } = await vk(lease, server);
    expect((await vk(takeOver, server)).data.error?.message).toMatch(/claude still works/);
    age(state, 31);
    expect((await vk(["gh:issue:claim", "5", "--agent", "agy"], server)).code).toBe(2);
    const taken = await vk(takeOver, server);
    expect(taken.code).toBe(0);
    expect(state.comments).toHaveLength(1);
    expect(state.comments[0]?.body).toContain("agent=agy");
    const old = await vk(renew(idOf(data)), server);
    expect([old.code, old.writes]).toEqual([2, []]);
    // The new claim has no lease, so nobody can take it over or renew it.
    age(state, 9999);
    expect((await vk(takeOver, server)).data.error?.message).toMatch(/has no lease/);
    expect((await vk(renew(idOf(taken.data)), server)).code).toBe(1);
  });

  it("gives the card to one of two agents that take over, or to the one that came back", async () => {
    const other = "<!-- vk-claim agent=grok id=grok -->";
    for (const [came, body] of [
      ["grok", other],
      ["claude", null],
    ] as const) {
      const { server, state, add } = github(STATUSES.ready.label);
      await vk(lease, server);
      age(state, 31);
      const first = state.comments[0];
      const race: Server = (call, sent) => {
        if (call.startsWith("POST") && body) add(body);
        if (call.startsWith("POST") && !body && first) first.updated_at = new Date().toISOString();
        return server(call, sent);
      };
      const { code, data } = await vk(takeOver, race);
      expect([code, data.error?.message]).toEqual([2, expect.stringContaining(`by ${came}`)]);
      expect(state.comments.some((entry) => entry.body.includes("agent=agy"))).toBe(false);
      expect(state.status).toBe(STATUSES["in-progress"].label);
    }
  });

  it("tells an agent whose comment goes away while it renews", async () => {
    const { server, state } = github(STATUSES.ready.label);
    const { data } = await vk(lease, server);
    const gone: Server = (call, body) => {
      if (call.startsWith("PATCH")) state.comments.splice(0);
      return server(call, body);
    };
    expect((await vk(renew(idOf(data)), gone)).code).toBe(2);
  });

  it("refuses a bad lease or device, and writes nothing with --dry-run", async () => {
    const { server, state } = github(STATUSES.ready.label);
    for (const bad of [
      ["--lease", "0"],
      ["--lease", "1441"],
      ["--lease", "x"],
      ["--device", "My PC"],
    ]) {
      expect((await vk([...args, ...bad], server)).code).toBe(1);
    }
    const home = tempTree();
    expect((await vk([...lease, "--dry-run"], server, {}, { home })).writes).toEqual([]);
    expect(existsSync(path.join(home, ".vishwakarma"))).toBe(false);
    expect(state.comments).toEqual([]);
  });

  it("refuses a card that is not ready, and one that is not on the board", async () => {
    expect((await vk(args, github(STATUSES.backlog.label).server)).code).toBe(2);
    const wrong = { ".vishwakarma/vk.json": { name: "a", github: { project: 9 } } };
    const lost = await vk(args, github(STATUSES.ready.label).server, wrong);
    expect(lost.data.error?.message).toMatch(/not on the board/);
  });

  it("puts a new issue on the board when it is moved", async () => {
    const options = Object.values(STATUSES).map(({ label }) => ({ id: label, name: label }));
    const server =
      (title: string, id?: string): Server =>
      (call) => {
        if (call.includes("repositoryOwner")) {
          const fields = { nodes: [{ id: "Status", name: "Status", options }] };
          const board = { id: "p", number: 1, title, url: "https://x/1", template: false };
          const nodes = [{ ...board, views: { nodes: [] }, fields }];
          return {
            data: {
              repositoryOwner: { __typename: "Organization", id: "O", projectsV2: { nodes } },
            },
          };
        }
        if (call.includes("addProjectV2ItemById")) {
          return { data: { addProjectV2ItemById: { item: { id: "new" } } } };
        }
        if (call.startsWith("graphql mutation")) return { data: {} };
        if (call.startsWith("graphql")) {
          const issue = id ? { id, labels: { nodes: [] }, projectItems: { nodes: [] } } : null;
          return { data: { repository: { issue } } };
        }
        return [];
      };
    const files = {
      ".github/project.json": { title: "Work", template: false, fields: [], views: [] },
    };
    const args = ["gh:issue:move", "5", "--status", "ready"];
    const moved = await vk(args, server("Work", "I"), files);
    expect(moved.code).toBe(0);
    expect(moved.writes.map((call) => call.split(" ").at(-1))).toEqual([
      "addProjectV2ItemById",
      "updateProjectV2ItemFieldValue",
    ]);
    expect((await vk(args, server("Other", "I"), files)).data.error?.message).toMatch(
      /no board "Work"/,
    );
    expect((await vk(args, server("Work"), files)).data.error?.message).toMatch(/no issue 5/);
    const claim = await vk(["gh:issue:claim", "5", "--agent", "agy"], server("Work", "I"), files);
    expect([claim.code, claim.writes]).toEqual([1, []]);
  });

  it("moves a card, and releases the claim when it goes back", async () => {
    const { server, state, add } = github(STATUSES["in-progress"].label);
    add("<!-- vk-claim agent=claude id=1 -->");
    expect(
      (await vk(["gh:issue:move", "5", "--status", "ready", "--dry-run"], server)).writes,
    ).toEqual([]);
    expect((await vk(["gh:issue:move", "5", "--status", "ready"], server)).code).toBe(0);
    expect(state.status).toBe(STATUSES.ready.label);
    expect(state.comments.at(-1)?.body).toContain("<!-- vk-release -->");
    expect((await vk(["gh:issue:move", "5", "--status", "done"], server)).code).toBe(2);
  });
});

describe("gh:project", () => {
  const files = {
    ".github/project.json": {
      title: "Work",
      template: true,
      fields: [
        {
          name: "Status",
          type: "SINGLE_SELECT",
          options: [{ name: "New", color: "GRAY", description: "" }],
        },
        { name: "Sprint", type: "ITERATION", durationDays: 7 },
      ],
      views: [{ name: "Ready", layout: "TABLE_LAYOUT", filter: "status:New" }],
    },
  };
  function github(exists: boolean) {
    let made = exists;
    const inputs: Record<string, unknown>[] = [];
    const server: Server = (call, body) => {
      if (call.includes("repositoryOwner")) {
        const project = {
          ...{ id: "p", number: 1, title: "Work", url: "https://x/1", template: false },
          views: { nodes: [] },
          fields: { nodes: [{ id: "s", name: "Status", options: [{ id: "o", name: "Todo" }] }] },
        };
        const nodes = made ? [project] : [];
        return {
          data: { repositoryOwner: { __typename: "Organization", id: "O", projectsV2: { nodes } } },
        };
      }
      if (call.includes("repository(owner")) return { data: { repository: { id: "R" } } };
      made ||= call.includes("createProjectV2(");
      inputs.push((body.variables as { input: Record<string, unknown> }).input);
      const name = /\{ (\w+)\(input/.exec(call)?.[1] ?? "";
      return { data: { [name]: { projectV2View: { id: "v" } } } };
    };
    return { server, inputs };
  }

  it("creates the board with its fields and views, and keeps options it does not know", async () => {
    const { server, inputs } = github(false);
    const { code, data, writes } = await vk(["gh:project:init", "--yes"], server, files);
    expect([code, data.url]).toEqual([0, "https://x/1"]);
    expect(writes.map((call) => call.split(" ").at(-1))).toEqual([
      ...["createProjectV2", "updateProjectV2", "updateProjectV2Field", "createProjectV2Field"],
      ...["createProjectV2View", "updateProjectV2View", "linkProjectV2ToRepository"],
      "markProjectV2AsTemplate",
    ]);
    expect(inputs[2]).toMatchObject({
      singleSelectOptions: [{ name: "New" }, { id: "o", name: "Todo" }],
    });
  });

  it("inspects without writing, and falls back to the built-in board", async () => {
    const { server } = github(true);
    const seen = await vk(["gh:project:inspect"], server, files);
    expect(seen.data).toMatchObject({
      url: "https://x/1",
      missing: { fields: ["Sprint"], options: ["Status"], views: ["Ready"] },
    });
    const dry = await vk(["gh:project:init", "--dry-run", "--owner", "me"], server);
    expect(dry.data).toMatchObject({ title: "Engineering", owner: "me", url: null });
    expect([...seen.writes, ...dry.writes]).toEqual([]);
    const bad = await vk(["gh:project:inspect"], server, { ".github/project.json": {} });
    expect(bad.data.error?.message).toMatch(/not a valid board/);
    const nobody = await vk(
      ["gh:project:inspect"],
      () => ({ data: { repositoryOwner: null } }),
      files,
    );
    expect(nobody.data.error?.message).toMatch(/no GitHub user/);
  });
});

describe("gh:org", () => {
  const repo = (name: string, isPrivate: boolean) => ({
    name,
    private: isPrivate,
    archived: false,
  });
  const server =
    (plan: string, isPrivate: boolean, rulesets: object[] = []): Server =>
    (call) => {
      if (call === "GET users/acme") return { type: "Organization" };
      if (call === "GET orgs/acme") return { login: "acme", plan: { name: plan } };
      if (call.startsWith("GET users/acme/repos")) return [repo("app", false)];
      if (call.startsWith("GET orgs/acme/repos")) return [repo("old", false), repo("secret", true)];
      if (call.startsWith("GET repos/acme/app/rulesets")) return rulesets;
      if (call.startsWith("GET repos/acme/old/branches")) return [{ name: "main" }];
      if (call === "GET repos/acme/app") return repo("app", isPrivate);
      return /^(?:POST|PUT) repos\/acme\/app\/rulesets/.test(call) ? {} : undefined;
    };
  const active = { id: 3, name: "vk branch guard", enforcement: "active" };

  it("audits what each repo has and what its plan allows", async () => {
    const { data, writes } = await vk(["gh:org:audit"], server("free", false, [active]));
    expect(data).toMatchObject({
      plan: "free",
      repos: [
        { name: "app", guarded: true, use: "ruleset" },
        { name: "old", guarded: true, use: "ruleset" },
        { name: "secret", guarded: false, use: "workflow" },
      ],
    });
    expect(writes).toEqual([]);
  });

  it("creates the ruleset of a public repo, and updates it later", async () => {
    const args = ["gh:org:ruleset", "--yes"];
    expect((await vk(args, server("free", false))).writes).toEqual([
      "POST repos/acme/app/rulesets",
    ]);
    expect((await vk(args, server("free", false, [active]))).writes).toEqual([
      "PUT repos/acme/app/rulesets/3",
    ]);
    expect((await vk(args, server("team", true))).data.kind).toBe("ruleset");
  });

  it("writes a workflow for a private repo on GitHub Free", async () => {
    const { root, data, writes } = await vk(["gh:org:ruleset", "--yes"], server("free", true));
    expect([data.kind, writes]).toEqual(["workflow", []]);
    const file = path.join(root, ".github/workflows/branch-guard.yml");
    expect(readFileSync(file, "utf8")).toMatch(
      /branches: \["main", "develop"\][\s\S]*\$\{\{ github\.token \}\}/,
    );
    writeFileSync(file, "mine");
    const kept = await vk(["gh:org:ruleset", "--yes"], server("free", true), {}, { cwd: root });
    expect(kept.code).toBe(2);
    expect((await vk(["gh:org:ruleset", "--dry-run"], server("free", true))).data.dryRun).toBe(
      true,
    );
  });

  it("reports what gh says, and a repo without GitHub", async () => {
    expect((await vk(["gh:org:audit"], none)).data.error?.message).toMatch(/no answer for/);
    const lone = { exec: () => ({ code: 1, stdout: "", stderr: "" }) };
    expect((await vk(["gh:org:audit"], none, {}, lone)).data.error?.message).toMatch(
      /no GitHub remote/,
    );
  });
});
