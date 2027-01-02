// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { slugify } from "../../src/commands/issues.js";
import { vk, type Server } from "../fake-github.js";

const URL = "https://x/1";
const text = (stdout: string) => ({ code: 0, stdout });
const files = { "body.md": "Some text\n", "empty.md": " \n" };
const BODY = ["--body-file", "body.md"];
const green = [{ name: "ci", status: "COMPLETED", conclusion: "SUCCESS" }];
const pull = (over: object = {}) => ({
  number: 1,
  title: "Bump x",
  url: URL,
  state: "OPEN",
  isDraft: false,
  headRefName: "dependabot/npm/x",
  headRefOid: "abc",
  baseRefName: "develop",
  mergeStateStatus: "CLEAN",
  reviewDecision: null,
  author: { login: "app/dependabot" },
  statusCheckRollup: green,
  ...over,
});

describe("gh:pr:checks", () => {
  const checks = async (statusCheckRollup: object[] | null, ...extra: string[]) =>
    vk(["gh:pr:checks", "#1", ...extra], () => pull({ statusCheckRollup }));

  it("turns the result into an exit code", async () => {
    expect((await checks(green)).data.checks).toEqual([{ name: "ci", result: "success" }]);
    expect((await checks(green)).code).toBe(0);
    expect((await checks([{ context: "old", state: "FAILURE" }])).code).toBe(1);
    expect((await checks([{ name: "ci", status: "QUEUED", conclusion: "" }])).code).toBe(2);
    expect((await checks(null)).data.state).toBe("none");
    expect((await vk(["gh:pr:checks", "x"], () => pull())).data.error?.message).toMatch(/"x"/);
  });

  it("waits for the result", async () => {
    let looks = 0;
    const server: Server = () =>
      pull(looks++ < 2 ? { statusCheckRollup: [{ status: "IN_PROGRESS" }] } : {});
    expect((await vk(["gh:pr:checks", "1", "--watch"], server)).data.state).toBe("green");
    expect(looks).toBe(3);
    const never = await checks([{ status: "QUEUED" }], "--watch", "--minutes", "1");
    expect(never.data.error?.message).toMatch(/did not finish in 1 minutes/);
  });
});

describe("gh:pr:edit and gh:pr:assign", () => {
  it("changes only what was given", async () => {
    const sent: object[] = [];
    const server: Server = (_call, body) => (sent.push(body), {});
    const { writes } = await vk(["gh:pr:edit", "3", "--title", "New", "--yes"], server);
    expect(writes).toEqual(["PATCH repos/acme/app/pulls/3"]);
    await vk(["gh:pr:edit", "3", ...BODY, "--yes"], server, files);
    expect(sent).toEqual([{ title: "New" }, { body: "Some text\n" }]);
    const dry = await vk(["gh:pr:edit", "3", "--title", "New", "--dry-run"], server);
    expect([dry.code, dry.writes]).toEqual([0, []]);
    expect((await vk(["gh:pr:edit", "3", "--title", "New"], server)).code).toBe(1);
    expect((await vk(["gh:pr:edit", "3"], server)).data.error?.message).toMatch(/--title/);
    for (const file of ["empty.md", "lost.md"]) {
      const args = ["gh:pr:edit", "3", "--body-file", file, "--yes"];
      expect((await vk(args, server, files)).data.error?.message).toContain(file);
    }
  });

  it("notices people GitHub left out", async () => {
    const server: Server = () => ({ assignees: [{ login: "Ana" }] });
    expect((await vk(["gh:pr:assign", "3", "ana", "--yes"], server)).code).toBe(0);
    const lost = await vk(["gh:pr:assign", "3", "ana", "bo", "--yes"], server);
    expect(lost.data.error?.message).toMatch(/did not assign bo/);
  });
});

describe("gh:pr:dependabot", () => {
  const merge = ["gh:pr:dependabot", "merge", "1", "--yes"];

  it("lists only its own pull requests", async () => {
    const server: Server = () => [pull(), pull({ number: 2, author: { login: "ana" } })];
    const { data } = await vk(["gh:pr:dependabot", "list"], server);
    expect(data.pulls).toMatchObject([{ number: 1, checks: "green", behind: false }]);
    expect((await vk(["gh:pr:dependabot", "list"], () => [])).data.pulls).toEqual([]);
  });

  it("asks for a rebase, waits, merges and deletes the branch", async () => {
    let looks = 0;
    const server: Server = (call) =>
      call.startsWith("pr view")
        ? pull(looks++ < 3 ? { mergeStateStatus: "BEHIND" } : { headRefOid: "def" })
        : { html_url: `${URL}#comment` };
    const { code, writes } = await vk([...merge, "--admin"], server);
    expect(code).toBe(0);
    expect(writes).toEqual([
      "POST repos/acme/app/issues/1/comments",
      `pr merge ${URL} --merge --match-head-commit def --admin`,
      "DELETE repos/acme/app/git/refs/heads/dependabot/npm/x",
    ]);
  });

  it("refuses what it must not merge", async () => {
    const cases: [object, RegExp][] = [
      [{ author: { login: "eve" } }, /not from Dependabot/],
      [{ author: null }, /not from Dependabot/],
      [{ state: "MERGED" }, /merged, not open/],
      [{ baseRefName: "main" }, /not to develop/],
      [{ statusCheckRollup: [{ state: "FAILURE" }] }, /check that failed/],
    ];
    for (const [over, why] of cases) {
      const { code, data, writes } = await vk(merge, () => pull(over));
      expect(data.error?.message).toMatch(why);
      expect([code, writes]).toEqual([2, []]);
    }
  });

  it("closes one with a reason", async () => {
    const said: unknown[] = [];
    const server: Server = (call, body) => {
      if (call.startsWith("POST")) {
        said.push(body.body);
        return { html_url: `${URL}#comment` };
      }
      return call.startsWith("DELETE") ? { code: 1, stderr: "HTTP 422" } : pull();
    };
    const args = ["gh:pr:dependabot", "close", "1", "--comment-file", "body.md", "--yes"];
    const { code, writes } = await vk(args, server, files);
    expect([code, said, writes[1]]).toEqual([0, ["Some text\n"], `pr close ${URL}`]);
  });
});

describe("workflow runs", () => {
  const run = (status: string, conclusion: string | null = null, id = 5) => ({
    databaseId: id,
    displayTitle: "ci",
    headBranch: "develop",
    status,
    conclusion,
    url: "https://x/run/5",
  });

  it("watches the newest run of a workflow", async () => {
    let looks = 0;
    const server: Server = (call) => {
      looks++;
      if (call.startsWith("run list")) return looks < 3 ? [] : [run("queued")];
      return run(...((looks < 5 ? ["in_progress"] : ["completed", "failure"]) as [string]));
    };
    const { code, data } = await vk(["gh:run:watch", "ci.yml", "develop"], server);
    expect([code, data.conclusion]).toEqual([1, "failure"]);
    const none = await vk(["gh:run:watch", "ci.yml", "x"], () => []);
    expect(none.data.error?.message).toMatch(/ci\.yml has no run for x/);
    const slow = await vk(["gh:run:watch", "5", "--minutes", "1"], () => run("queued"));
    expect(slow.data.error?.message).toMatch(/did not finish/);
    expect((await vk(["gh:run:watch", "5"], () => run("completed", "success"))).code).toBe(0);
  });

  it("shows the logs", async () => {
    const ran: string[][] = [];
    const extra = { run: (command: string[]) => (ran.push(command), ran.length < 3 ? 0 : 1) };
    const server: Server = (call) => (call.startsWith("run list") ? [run("x")] : run("x"));
    expect((await vk(["gh:run:logs", "5"], server, {}, extra)).code).toBe(0);
    await vk(["gh:run:logs", "ci.yml", "--all"], server, {}, extra);
    expect(ran.map((command) => command.at(-1))).toEqual(["--log-failed", "--log"]);
    const lost = await vk(["gh:run:logs", "5"], server, {}, extra);
    expect(lost.data.error?.message).toMatch(/could not be read/);
    expect((await vk(["gh:run:logs", "ci.yml"], () => [])).code).toBe(1);
  });

  it("runs failed jobs again", async () => {
    const server: Server = () => run("completed", "success");
    const again = await vk(["gh:run:rerun", "5", "--yes"], server);
    expect([again.code, again.writes]).toEqual([0, ["run rerun 5 --failed"]]);
    const all = await vk(["gh:run:rerun", "5", "--all", "--no-watch", "--yes"], server);
    expect(all.writes).toEqual(["run rerun 5"]);
    const failed = await vk(["gh:run:rerun", "5", "--yes"], () => run("completed", "failure"));
    expect(failed.code).toBe(1);
  });

  it("sums up a release", async () => {
    const server =
      (runs: object[], release: boolean, tags?: string): Server =>
      (call) => {
        if (call.startsWith("run list")) return runs;
        if (call.startsWith("run view")) return run("completed", "success");
        if (call.startsWith("release view")) return release ? text(`${URL}\n`) : undefined;
        return tags !== undefined && call.startsWith("GET users/") ? text(tags) : undefined;
      };
    const pkg = { "package.json": { version: "1.2.0" } };
    const done = [run("completed", "success")];
    const good = await vk(["gh:release:status"], server(done, true), pkg);
    expect(good).toMatchObject({ code: 0, data: { tag: "v1.2.0", release: URL, image: null } });
    expect((await vk(["gh:release:status"], server(done, false), pkg)).code).toBe(1);
    expect((await vk(["gh:release:status"], server([run("queued")], false), pkg)).code).toBe(2);
    const watched = ["gh:release:status", "v1.0.0", "--watch"];
    expect((await vk(watched, server([run("queued")], true))).code).toBe(0);
    expect((await vk(["gh:release:status"], server([], false))).code).toBe(1);
    const image = { ...pkg, Dockerfile: "FROM scratch" };
    const status = async (tags?: string) =>
      vk(["gh:release:status"], server(done, true, tags), image);
    expect((await status("latest\nv1.2.0\n")).data.image).toBe(true);
    expect((await status("1.2.0\n")).code).toBe(0);
    expect((await status("latest\n")).code).toBe(1);
    expect(await status()).toMatchObject({ code: 0, data: { image: null } });
  });
});

describe("gh:issue:create and gh:comment:create", () => {
  it("creates an issue and names its branch", async () => {
    const args = ["gh:issue:create", "--title", "✨ FR: Add a login", ...BODY];
    const more = ["--label", "a", "--label", "b", "--assignee", "ana", "--milestone", "v1"];
    const server: Server = () => text("https://github.com/acme/app/issues/12\n");
    const { data, writes } = await vk([...args, ...more, "--yes"], server, files);
    expect(data).toMatchObject({ number: 12, name: "12-add-a-login", labels: ["a", "b"] });
    expect(writes[0]).toMatch(/--label a --label b --assignee ana --milestone v1$/);
    expect((await vk([...args, "--dry-run"], server, files)).writes).toEqual([]);
    const startOf = async (title: string, ...more: string[]): Promise<unknown> => {
      const answer = ["gh:issue:create", "--title", title, ...BODY, ...more, "--yes"];
      return (await vk(answer, server, files)).data.start;
    };
    expect(await startOf("✨ FR: Add a login")).toBe("vk gf:feature:start 12-add-a-login");
    expect(await startOf("🐛 BUG: No login")).toBe("vk gf:bugfix:start 12-no-login");
    expect(await startOf("No login", "--label", "✨ type:bug")).toBe(
      "vk gf:bugfix:start 12-no-login",
    );
    const odd = await vk([...args, "--yes"], () => text("done"), files);
    expect(odd.data.error?.message).toMatch(/did not say/);
  });

  it("makes short names", () => {
    expect(slugify("🐛 BUG: Größe & Café")).toBe("gro-e-cafe");
    expect(slugify("Fix: the thing")).toBe("the-thing");
    expect(slugify("Prefix stays")).toBe("prefix-stays");
    expect(slugify("✨")).toBe("issue");
    expect(slugify("word ".repeat(30)).length).toBeLessThanOrEqual(50);
    expect(slugify("x".repeat(80))).toHaveLength(50);
  });

  it("comments", async () => {
    const server: Server = (_call, body) => ({ html_url: `${URL}?${String(body.body).trim()}` });
    const { data } = await vk(["gh:comment:create", "4", ...BODY, "--yes"], server, files);
    expect(data.url).toBe(`${URL}?Some text`);
  });
});

describe("gh:milestone:ensure", () => {
  const known = { number: 2, title: "v1", description: "One", due_on: "2027-01-31T12:00:00Z" };
  const server: Server = (call, body) => {
    if (call.startsWith("GET repos/acme/other/")) return [{ ...known, html_url: URL }];
    if (call.startsWith("GET")) return [{ ...known, title: "v0", html_url: URL }];
    return { ...known, ...body, html_url: URL };
  };
  const ensure = async (...args: string[]) => vk(["gh:milestone:ensure", ...args, "--yes"], server);

  it("creates it once, also from another repo", async () => {
    expect(await ensure("v0")).toMatchObject({ code: 0, writes: [], data: { created: false } });
    expect((await ensure("v1", "--copy-from", "other")).data).toMatchObject({
      created: true,
      description: "One",
      due: "2027-01-31",
    });
    expect((await ensure("v1", "--due", "2027-02-01")).data.due).toBe("2027-02-01");
    expect((await ensure("v1", "--due", "2027-13-01")).data.error?.message).toMatch(/not a date/);
    expect((await ensure("v2", "--copy-from", "other")).data.error?.message).toMatch(
      /no milestone/,
    );
  });
});

describe("gh:repo:visibility", () => {
  const server = (sticks = true): Server => {
    let now = "private";
    return (call, body) => {
      if (call.startsWith("PATCH") && sticks) now = String(body.visibility);
      return text(`${now}\n`);
    };
  };

  it("changes it only with a yes, and checks the result", async () => {
    const args = ["gh:repo:visibility", "--public"];
    expect((await vk(args, server())).data.error?.message).toMatch(/--yes/);
    expect((await vk([...args, "--dry-run"], server())).writes).toEqual([]);
    expect((await vk([...args, "--yes"], server())).data).toMatchObject({ changed: true });
    expect((await vk([...args, "--yes"], server(false))).data.error?.message).toMatch(/still/);
    const same = await vk(["gh:repo:visibility", "--private"], server());
    expect(same).toMatchObject({ code: 0, writes: [], data: { changed: false } });
    expect((await vk(["gh:repo:visibility"], server())).data.error?.message).toMatch(/either/);
    expect((await vk([...args, "--private"], server())).code).toBe(1);
  });
});

describe("gh:pr:list", () => {
  it("passes the people on, and says what each pull request waits for", async () => {
    const asked: string[] = [];
    const server: Server = (call) => {
      asked.push(call.replace(/ --json .*/, ""));
      return call === "GET user"
        ? { login: "ana" }
        : [
            pull({ statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }] }),
            pull({ number: 2, mergeStateStatus: "DIRTY", reviewDecision: "CHANGES_REQUESTED" }),
            pull({ number: 3, mergeable: "UNKNOWN", isDraft: true, author: null }),
          ];
    };
    const people = ["--assignee", "@me", "--author", "bo", "--reviewer", "cy"];
    const { code, data, writes } = await vk(["gh:pr:list", ...people], server);
    expect([code, writes]).toEqual([0, []]);
    expect(asked.at(-1)).toBe(
      "pr list --state open --limit 100 --assignee ana --author bo --search review-requested:cy",
    );
    expect(data.pulls).toMatchObject([
      { number: 1, checks: "failed", conflict: false },
      { number: 2, conflict: true, review: "changes-requested" },
      { number: 3, conflict: null, draft: true, author: null },
    ]);
  });

  it("refuses a login that could be an option or a search", async () => {
    for (const login of ["--web", "a b", "a:b", ""]) {
      const { code, writes } = await vk(["gh:pr:list", `--reviewer=${login}`], () => []);
      expect([code, writes]).toEqual([1, []]);
    }
  });
});
