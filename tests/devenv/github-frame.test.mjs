// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CI_STEPS } from "../../.devenv/tools/docker/ci-linux.mjs";
import { statusOption } from "../../.devenv/tools/gh/issue/move.mjs";
import { parseIssueFile, resolveFieldValues } from "../../.devenv/tools/gh/issue/seed.mjs";
import {
  mergeOptions,
  planBoard,
  readBoard,
  viewChanges,
  viewInput,
} from "../../.devenv/tools/gh/project/init.mjs";
import { allPages, nextStatus, pickRepos } from "../../.devenv/tools/gh/project/sync.mjs";
import { planRepo } from "../../.devenv/tools/gh/repo/create.mjs";
import { defaultLabelsForGitFlowType } from "../../.devenv/tools/git-flow/utils/labels.mjs";

const pkg = { description: "d", repository: { url: "git+https://github.com/o/r.git" } };

describe("planRepo", () => {
  it("reads the repo from package.json", () => {
    expect(planRepo(pkg, ["--public"])).toEqual({
      repo: "o/r",
      visibility: "public",
      description: "d",
      remote: "git@github.com:o/r.git",
    });
  });

  it("needs exactly one visibility", () => {
    expect(() => planRepo(pkg, [])).toThrow(/exactly one/);
    expect(() => planRepo(pkg, ["--public", "--private"])).toThrow(/exactly one/);
  });
});

describe("planBoard", () => {
  const board = readBoard();

  it("creates everything when there is no board", () => {
    const plan = planBoard(board, undefined);
    expect(plan.create).toHaveLength(board.fields.length);
    expect(plan.views).toHaveLength(board.views.length);
  });

  it("updates only a field whose options are missing", () => {
    const status = { id: "S", name: "Status", options: [{ id: "1", name: "Todo" }] };
    const size = board.fields.find((field) => field.name === "Size");
    const plan = planBoard(board, {
      fields: { nodes: [status, { ...size, id: "Z" }] },
      views: { nodes: [{ name: board.views[0].name }] },
    });
    expect(plan.update.map((item) => item.field.name)).toEqual(["Status"]);
    expect(plan.create.map((field) => field.name)).not.toContain("Size");
    expect(plan.views).toHaveLength(board.views.length - 1);
  });

  it("keeps the ids of options that already exist", () => {
    expect(mergeOptions([{ name: "a" }, { name: "b" }], [{ id: "1", name: "b" }])).toEqual([
      { name: "a" },
      { name: "b", id: "1" },
    ]);
  });
});

describe("board views", () => {
  it("renames a view instead of creating it again", () => {
    const view = { name: "New", was: "Old", layout: "TABLE_LAYOUT" };
    const board = { fields: [], views: [view] };
    const current = { id: "V", name: "Old", layout: "TABLE_LAYOUT" };
    const plan = planBoard(board, { fields: { nodes: [] }, views: { nodes: [current] } });
    expect(plan.views).toEqual([]);
    expect(plan.adjust).toEqual([{ view, current, changes: { name: "New" } }]);
  });

  it("leaves alone what the definition does not mention", () => {
    const current = {
      name: "Board",
      layout: "BOARD_LAYOUT",
      filter: "is:open",
      configuration: { visibleFields: { nodes: [{ name: "Title" }] } },
    };
    expect(viewChanges({ name: "Board", layout: "BOARD_LAYOUT" }, current)).toEqual({});
    expect(
      viewChanges(
        { name: "Board", layout: "TABLE_LAYOUT", filter: "is:pr", fields: ["Title", "Size"] },
        current,
      ),
    ).toEqual({ layout: "TABLE_LAYOUT", filter: "is:pr", fields: ["Title", "Size"] });
  });

  it("sends field ids and refuses an unknown field", () => {
    const fields = [{ id: "F", name: "Title" }];
    expect(viewInput({ filter: "x", fields: ["Title"] }, fields)).toEqual({
      filter: "x",
      configuration: { visibleFieldIds: ["F"] },
    });
    expect(() => viewInput({ fields: ["Nope"] }, fields)).toThrow(/no field "Nope"/);
  });

  it("has unique names", () => {
    const names = readBoard().views.map((view) => view.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("gh:project:sync", () => {
  const issue = (state, labels = [], pulls = [], branches = 0) => ({
    state,
    linkedBranches: { totalCount: branches },
    labels: { nodes: labels.map((name) => ({ name })) },
    closedByPullRequestsReferences: { nodes: pulls.map((item) => ({ state: item })) },
  });

  it("skips excluded and archived repos", () => {
    const repos = [{ name: "a" }, { name: "b" }, { name: "c", isArchived: true }];
    expect(pickRepos(repos, ["b"])).toEqual({ wanted: [repos[0]], archived: [repos[2]] });
    expect(readBoard().repositories.exclude).toEqual(["storage-base", "dbms-base"]);
  });

  it("moves closed cards to done, once", () => {
    expect(nextStatus(issue("CLOSED"), "🚧 In Progress")).toBe("done");
    expect(nextStatus({ state: "MERGED" }, undefined)).toBe("done");
    expect(nextStatus(issue("CLOSED"), "✅ Done")).toBeNull();
  });

  it("fills in an empty status and keeps a chosen one", () => {
    expect(nextStatus(issue("OPEN"), "🚦 Ready")).toBeNull();
    expect(nextStatus({ state: "OPEN" }, undefined)).toBe("in-review");
    expect(nextStatus(issue("OPEN", ["🚦 status:blocked"]), undefined)).toBe("blocked");
    expect(nextStatus(issue("OPEN", [], ["MERGED", "OPEN"]), undefined)).toBe("in-review");
    expect(nextStatus(issue("OPEN", ["bug"]), undefined)).toBe("backlog");
  });

  it("moves a waiting card when its work starts, but not one that is further", () => {
    for (const current of [undefined, "📋 Backlog", "🚦 Ready"]) {
      expect(nextStatus(issue("OPEN", [], [], 1), current)).toBe("in-progress");
      expect(nextStatus(issue("OPEN", [], ["OPEN"], 1), current)).toBe("in-review");
    }
    for (const current of ["🚧 In Progress", "👀 In Review", "🚫 Blocked"]) {
      expect(nextStatus(issue("OPEN", [], ["OPEN"], 1), current)).toBeNull();
    }
  });

  it("follows the blocked label", () => {
    const blocked = issue("OPEN", ["🚦 status:blocked"], [], 1);
    expect(nextStatus(blocked, "🚧 In Progress")).toBe("blocked");
    expect(nextStatus(blocked, "🚫 Blocked")).toBeNull();
  });

  it("reads every page", () => {
    const pages = [
      { nodes: [1], pageInfo: { hasNextPage: true, endCursor: "x" } },
      { nodes: [2], pageInfo: { hasNextPage: false, endCursor: "y" } },
    ];
    expect(allPages((after) => pages[after ? 1 : 0])).toEqual([1, 2]);
  });
});

describe("issue files", () => {
  it("parses front matter and body", () => {
    expect(parseIssueFile('---\r\n{ "title": "T" }\r\n---\r\n\r\nBody\r\n')).toEqual({
      title: "T",
      labels: [],
      assignees: [],
      fields: {},
      body: "Body",
    });
    expect(() => parseIssueFile("Body")).toThrow(/front matter/);
  });

  it("refuses an unknown option", () => {
    const fields = [{ id: "F", name: "Size", options: [{ id: "O", name: "S" }] }];
    expect(resolveFieldValues({ Size: "S" }, fields)).toEqual([{ fieldId: "F", optionId: "O" }]);
    expect(() => resolveFieldValues({ Size: "XXL" }, fields)).toThrow(/no option/);
  });
});

describe("label catalog", () => {
  const read = (file) => readFileSync(new URL(`../../.github/${file}`, import.meta.url), "utf8");
  const names = JSON.parse(read("labels.json")).map((label) => label.name);

  it("has unique names and short descriptions", () => {
    expect(new Set(names).size).toBe(names.length);
    for (const label of JSON.parse(read("labels.json"))) {
      expect(label.description.length).toBeLessThanOrEqual(100);
    }
  });

  it("covers every label the scripts, forms and Dependabot apply", () => {
    const used = ["feature", "bugfix", "hotfix", "release", "support"].flatMap(
      defaultLabelsForGitFlowType,
    );
    const forms = readdirSync(new URL("../../.github/ISSUE_TEMPLATE/", import.meta.url));
    for (const form of forms) {
      const line = read(`ISSUE_TEMPLATE/${form}`).match(/^labels: (\[.*\])$/m);
      if (line) used.push(...JSON.parse(line[1]));
    }
    for (const file of ["release.yml", "dependabot.yml"]) {
      used.push(...[...read(file).matchAll(/^\s+- "(\P{ASCII}[^"]*)"$/gmu)].map((m) => m[1]));
    }
    expect(used.filter((name) => !names.includes(name))).toEqual([]);
  });
});

describe("statusOption", () => {
  it("finds every board status from its label slug", () => {
    const status = readBoard().fields.find((field) => field.name === "Status").options;
    for (const slug of ["backlog", "ready", "in-progress", "in-review", "blocked", "done"]) {
      expect(statusOption(slug, status)).toBeDefined();
    }
    expect(statusOption("nope", status)).toBeUndefined();
  });
});

describe("docker:ci:linux", () => {
  it("runs every npm step of the CI workflow", () => {
    const workflow = readFileSync(
      new URL("../../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    );
    const steps = [...workflow.matchAll(/^ +- run: (npm run .+)$/gm)].map((match) => match[1]);
    expect(CI_STEPS).toEqual(["npm clean-install", ...steps]);
  });
});
