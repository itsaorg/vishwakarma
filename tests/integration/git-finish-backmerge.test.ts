// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { branches, commit, git, mergeOnGithub, setup } from "./git-repo.js";

describe("finish with a guarded develop", () => {
  it("opens a pull request for the way back when origin takes no push to develop", async () => {
    const repo = setup("github");
    const { root, origin, gh, vk } = repo;
    await vk(["gf:release:start", "1.0.0"]);
    commit(root, "CHANGELOG");
    gh["pr list"] = { code: 0, stdout: "[]" };
    gh["pr create"] = { code: 0, stdout: "https://x/1" };
    await vk(["gf:release:publish"]);
    mergeOnGithub(repo, "release/1.0.0", "main");
    const hook = path.join(origin ?? "", "hooks", "update");
    writeFileSync(hook, '#!/bin/sh\n[ "$1" != refs/heads/develop ]\n', { mode: 0o755 });
    const merged = gh["pr list"];
    const back = (conclusion: string): string =>
      JSON.stringify({
        ...{ number: 2, title: "back", url: "https://x/2", state: "OPEN", isDraft: false },
        ...{ headRefName: "main", headRefOid: git(origin ?? "", "rev-parse", "main") },
        ...{ baseRefName: "develop", mergeStateStatus: "CLEAN", reviewDecision: null },
        ...{ author: null, statusCheckRollup: [{ status: "COMPLETED", conclusion }] },
      });
    let isOpen = false;
    gh["pr list"] = (args) =>
      args.includes("main") && args.includes("develop")
        ? { code: 0, stdout: isOpen ? `[${back("FAILURE")}]` : "[]" }
        : merged;
    gh["pr create"] = () => ((isOpen = true), { code: 0, stdout: "https://x/2" });
    gh["pr view"] = { code: 0, stdout: back("FAILURE") };
    const red = await vk(["gf:release:finish", "--yes"]);
    expect(red.data.error?.message).toMatch(/x\/2 has a check that failed/);
    expect(branches(root)).toContain("release/1.0.0");

    gh["pr create"] = { code: 1 };
    gh["pr view"] = { code: 0, stdout: back("SUCCESS") };
    gh["pr merge"] = () => {
      writeFileSync(hook, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      git(origin ?? "", "update-ref", "refs/heads/develop", "main");
      return { code: 0 };
    };
    expect((await vk(["gf:release:finish", "--yes"])).data).toMatchObject({ warnings: [] });
    expect(branches(root)).toEqual(["develop", "main"]);
    expect(git(root, "rev-parse", "develop")).toBe(git(origin ?? "", "rev-parse", "main"));
  });
});
