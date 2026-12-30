// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { checkNpmAuth } from "../../src/doctor/checks.js";
import { distTag } from "../../src/npm/client.js";
import type { CliContext, ExecResult } from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

type Answers = Record<string, Partial<ExecResult> | (() => Partial<ExecResult>)>;
const json = (value: unknown) => ({ code: 0, stdout: JSON.stringify(value) });
const MISSING = { code: 1, stderr: "npm error code E404" };
const pkg = (over: object = {}) => ({
  ".git/HEAD": "",
  "package.json": { name: "@acme/app", version: "1.1.0", ...over },
});

/** Runs `vk` with a fake npm, and returns the exit code, the JSON and what a person would see run. */
async function vk(
  args: string[],
  answers: Answers = {},
  files: Record<string, unknown> = pkg(),
  overrides: Partial<CliContext> = {},
) {
  const root = tempTree(files);
  const ran: string[] = [];
  const context = fakeContext({
    cwd: root,
    platform: "linux",
    exec: (file, list) => {
      if (file === "git") return { code: 0, stdout: "git@github.com:acme/app.git\n", stderr: "" };
      const answer = answers[list[0] ?? ""] ?? {};
      const given = typeof answer === "function" ? answer() : answer;
      return { code: 1, stdout: "", stderr: "", ...given };
    },
    run: (command) => (ran.push(command.join(" ")), 0),
    shell: (command) => (ran.push(command), 0),
    ...overrides,
  });
  const code = await runCli([...args, "--json"], context);
  const data = JSON.parse(context.out()) as Record<string, unknown> & {
    error?: { message: string };
  };
  return { code, data, ran, root };
}

describe("npm:deps", () => {
  it("adds, removes and updates", async () => {
    const added = await vk(["npm:deps:add", "zod@^4", "--dev"]);
    expect(added.ran).toEqual(["npm install --save --save-dev zod@^4"]);
    expect((await vk(["npm:deps:remove", "zod"])).ran).toEqual(["npm uninstall --save zod"]);
    expect((await vk(["npm:deps:update"])).ran).toEqual(["npm update --save"]);
    expect((await vk(["npm:deps:update", "--dry-run"])).ran).toEqual([]);
    expect((await vk(["npm:deps:add", "--", "-g"])).data.error?.message).toMatch(/not a package/);
    const failed = await vk(["npm:deps:update"], {}, pkg(), { run: () => 1 });
    expect(failed.data.error?.message).toMatch(/npm update failed/);
    const none = await vk(["npm:deps:update"], {}, { ".git/HEAD": "" });
    expect(none.data.error?.message).toMatch(/no package\.json/);
  });

  it("tells a skipped major from a real gap", async () => {
    const files = {
      ...pkg(),
      ".github/dependabot.yml":
        'ignore:\n  - dependency-name: "typescript"\n    # note\n    update-types: ["version-update:semver-major"]\n',
    };
    const major = { current: "5.0.0", wanted: "5.0.0", latest: "7.0.0" };
    const behind = (value: object) => ({ outdated: { ...json(value), code: 1 } });
    const strict = ["npm:deps:outdated", "--strict"];
    expect((await vk(strict, behind({ typescript: major }), files)).code).toBe(0);
    expect((await vk(strict, behind({ other: major }), files)).code).toBe(1);
    const minor = { ...major, wanted: "5.1.0" };
    expect((await vk(strict, behind({ typescript: minor }), files)).code).toBe(1);
    expect(
      (await vk(strict, behind({ typescript: { ...major, current: undefined } }), files)).code,
    ).toBe(1);
    const plain = await vk(["npm:deps:outdated"], behind({ a: [major, { ...major }] }), files);
    expect([plain.code, plain.data.packages]).toMatchObject([0, [{ debt: true }, { name: "a" }]]);
    expect((await vk(strict, { outdated: { code: 0 } })).data.packages).toEqual([]);
    for (const outdated of [{ code: 1, stderr: "offline" }, json({ error: {} }), { stdout: "x" }]) {
      expect((await vk(strict, { outdated })).data.error?.message).toMatch(/could not check/);
    }
  });
});

describe("the rules in dependabot.yml", () => {
  const files = {
    ...pkg(),
    ".github/dependabot.yml": `ignore:
  - dependency-name: "expo-*"
    update-types:
      - "version-update:semver-major"
      - "version-update:semver-patch" # not: version-update:semver-minor
  - dependency-name: "@react-native/*"
  # - dependency-name: "*"
`,
  };
  const from = { current: "1.2.3", wanted: "1.2.3" };

  it.each([
    ["expo-camera", "2.0.0", false],
    ["expo-camera", "1.2.4", false],
    ["expo-camera", "1.3.0", true],
    ["expo-camera", "1.2.3-beta.1", true],
    ["my-expo-camera", "2.0.0", true],
    ["@react-native/jest-preset", "1.3.0", false],
    ["@react-native/jest-preset", "1.2.3-beta.1", false],
    ["@react-nativeX", "2.0.0", true],
  ])("%s to %s: debt is %s", async (name, latest, debt) => {
    const outdated = { ...json({ [name]: { ...from, latest } }), code: 1 };
    const { data } = await vk(["npm:deps:outdated"], { outdated }, files);
    expect(data.packages).toMatchObject([{ name, debt }]);
  });
});

describe("versions on npm", () => {
  it("lists them", async () => {
    const list = ["npm:list-published-versions"];
    expect((await vk(list, { view: json(["1.0.0", "2.0.0"]) })).data.versions).toHaveLength(2);
    const other = await vk([...list, "zod"], { view: json("1.0.0") });
    expect(other.data).toMatchObject({ name: "zod", versions: ["1.0.0"] });
    expect((await vk(list, { view: MISSING })).data.versions).toEqual([]);
    const lost = await vk(list, { view: { code: 1, stderr: "offline" } });
    expect(lost.data.error?.message).toMatch(/offline/);
  });

  it("keeps latest on the highest version", async () => {
    const tag = (version: string, all: string[], env = {}) => distTag(version, all, env).tag;
    expect(tag("1.0.0", [])).toBe("latest");
    expect(tag("1.1.0", ["1.0.0"])).toBe("latest");
    expect(tag("1.0.1", ["1.0.0", "2.0.0"])).toBe("line-v1");
    expect(tag("1.0.1", ["2.0.0"], { NPM_DIST_TAG: "next" })).toBe("next");
    const { data } = await vk(["npm:resolve-publish-dist-tag", "0.9.0"], { view: json(["1.0.0"]) });
    expect(data).toMatchObject({ version: "0.9.0", tag: "line-v0" });
  });

  it("starts npm without a shell on Windows", async () => {
    const node = tempTree({ "npm.cmd": "", "node_modules/npm/bin/npm-cli.js": "" });
    const started: string[][] = [];
    const extra: Partial<CliContext> = {
      platform: "win32",
      env: { Path: node },
      run: (command) => (started.push(command), 0),
    };
    await vk(["npm:deps:update"], {}, pkg(), extra);
    expect(started[0]?.slice(0, 3)).toEqual([
      process.execPath,
      path.join(node, "node_modules/npm/bin/npm-cli.js"),
      "update",
    ]);
    const lost = await vk(["npm:deps:update"], {}, pkg(), { ...extra, env: { Path: "" } });
    expect(lost.data.error?.message).toMatch(/npm was not found/);
  });
});

describe("npm:pack:smoke", () => {
  const smoke = async (files: string[], over: object = {}) => {
    const list = [{ files: files.map((name) => ({ path: name })) }];
    return vk(["npm:pack:smoke"], { pack: json(list) }, pkg(over));
  };

  it.each([
    [{ main: "expo-router/entry", dependencies: { "expo-router": "1" } }, 0],
    [{ main: "@acme/kit/entry.js", peerDependencies: { "@acme/kit": "1" } }, 0],
    [{ main: "expo-router/entry" }, 1],
    [{ main: "./dist/index.js", dependencies: { dist: "1" } }, 1],
    [{ main: "dist/index.js", dependencies: { "expo-router": "1" } }, 1],
    [{ bin: "expo-router/entry", dependencies: { "expo-router": "1" } }, 1],
  ])("accepts a main from a dependency: %o", async (manifest, code) => {
    expect((await smoke(["package.json"], manifest)).code).toBe(code);
  });

  it("finds what is missing and what must not be there", async () => {
    const manifest = {
      main: "./dist/index.js",
      bin: { app: "dist/cli.js" },
      exports: { ".": { default: "./dist/index.js" }, "./x/*": "./dist/x/*.js" },
    };
    const good = ["package.json", "dist/index.js", "dist/cli.js", ".env.example"];
    expect((await smoke(good, manifest)).code).toBe(0);
    const bad = await smoke(["dist/index.js", "app/.env", ".npmrc", "node_modules/a/b"], manifest);
    expect(bad.code).toBe(1);
    expect(bad.data).toMatchObject({ missing: ["dist/cli.js"] });
    expect(bad.data.secret).toHaveLength(3);
    const keyed = { pack: json({ "@acme/app": { files: [{ path: "a" }] } }) };
    expect((await vk(["npm:pack:smoke"], keyed)).data.files).toEqual(["a"]);
    expect((await vk(["npm:pack:smoke"])).data.error?.message).toMatch(/npm pack failed/);
  });
});

describe("publishing", () => {
  const signedIn = { whoami: { code: 0, stdout: "ana\n" } };
  const files = { ...pkg(), ".vishwakarma/vk.json": { name: "a", tasks: { build: ["make"] } } };

  it("builds and publishes a new version once", async () => {
    const answers = { ...signedIn, view: json(["1.0.0"]) };
    const { ran, data } = await vk(["npm:release", "--yes"], answers, files);
    expect(ran).toEqual(["make", "npm publish --access public --tag latest"]);
    expect(data).toMatchObject({ published: true, tag: "latest" });
    const worker = await vk(["npm:publish:worker", "--yes"], answers, files);
    expect(worker.ran).toHaveLength(1);
    const again = await vk(["npm:release", "--yes"], { view: json(["1.1.0"]) }, files);
    expect([again.code, again.ran]).toEqual([0, []]);
  });

  it("publishes nothing without a yes, a sign-in or a public package", async () => {
    const answers = { ...signedIn, view: MISSING };
    for (const name of ["npm:release", "npm:publish:worker", "npm:publish:local"]) {
      const asked = await vk([name], answers, files);
      expect(asked.data.error?.message).toMatch(/--yes/);
      const dry = await vk([name, "--dry-run"], answers, files);
      const stranger = await vk([name, "--yes"], { view: MISSING }, files);
      expect(stranger.data.error?.message).toMatch(/npm login/);
      const hidden = await vk([name, "--yes"], answers, pkg({ private: true }));
      expect(hidden.code).toBe(2);
      expect([asked, dry, stranger, hidden].flatMap(({ ran }) => ran)).toEqual([]);
    }
  });

  it("uses the identity of GitHub Actions", async () => {
    const extra = { env: { GITHUB_ACTIONS: "true" } };
    const { ran } = await vk(["npm:publish:worker", "--yes"], { view: MISSING }, files, extra);
    expect(ran).toEqual(["npm publish --access public --tag latest --provenance"]);
  });

  it("reserves a name with an empty package", async () => {
    let looks = 0;
    let folder = "";
    let sent: unknown;
    const run: CliContext["run"] = (command) => {
      folder = command[2] ?? "";
      sent = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8"));
      return 0;
    };
    const view = () => (looks++ < 3 ? MISSING : json(["0.0.0"]));
    const args = ["npm:publish:local", "--yes"];
    const manifest = pkg({ license: "MIT", dependencies: { a: "1" } });
    const { data } = await vk(args, { ...signedIn, view }, manifest, { run });
    expect(data).toMatchObject({ published: true, warnings: [] });
    expect(sent).toEqual({ name: "@acme/app", version: "0.0.0", license: "MIT" });
    expect(existsSync(folder)).toBe(false);
    const slow = await vk(args, { ...signedIn, view: MISSING }, manifest, { run });
    expect(slow.data.warnings).toHaveLength(1);
    expect((await vk(args, { view: json("0.0.0") })).data.published).toBe(false);
  });

  it("deprecates placeholders once there is a release", async () => {
    const npm = (latest: string, old: string[] = []) => ({
      exec: (file: string, list: string[]): ExecResult => {
        const [verb, spec = "", field] = list;
        const stdout =
          verb === "whoami"
            ? "ana"
            : field === "dist-tags.latest"
              ? latest
              : field === "versions"
                ? JSON.stringify(["0.0.0", "0.0.0-stage", "1.0.0"])
                : old.some((version) => spec.endsWith(`@${version}`))
                  ? "old"
                  : "";
        return { code: 0, stdout, stderr: "" };
      },
    });
    const args = ["npm:deprecate:reservation"];
    const done = await vk([...args, "--yes"], {}, pkg(), npm("1.0.0", ["0.0.0-stage"]));
    expect(done.ran).toEqual([
      "npm deprecate @acme/app@0.0.0 This version only reserved the name. Install 1.0.0 or later.",
    ]);
    const dry = await vk([...args, "--dry-run"], {}, pkg(), npm("1.0.0"));
    expect([dry.ran, dry.data.versions]).toEqual([[], ["0.0.0", "0.0.0-stage"]]);
    expect((await vk(args, {}, pkg(), npm("1.0.0"))).data.error?.message).toMatch(/--yes/);
    expect((await vk([...args, "--yes"], {}, pkg(), npm("0.0.0"))).code).toBe(2);
    const none = await vk([...args, "0.0.1"], {}, pkg(), npm("1.0.0"));
    expect([none.code, none.data.versions]).toEqual([0, []]);
    expect((await vk([...args, "latest"])).data.error?.message).toMatch(/not a version/);
    expect((await vk(args, { view: MISSING })).data.error?.message).toMatch(/could not look/);
  });

  it("trusts a workflow", async () => {
    const { ran } = await vk(["npm:trust", "--yes"], signedIn);
    expect(ran).toEqual([
      "npm trust github @acme/app --file release.yml --repo acme/app --allow-publish -y",
    ]);
    expect((await vk(["npm:trust"], signedIn)).code).toBe(1);
  });

  it("is part of vk doctor only for a public package", () => {
    const check = (files: object, code: number) =>
      checkNpmAuth(
        fakeContext({ platform: "linux", exec: () => ({ code, stdout: "ana", stderr: "" }) }),
        tempTree({ ...files }),
      ).map(({ state }) => state);
    expect(check(pkg(), 0)).toEqual(["ok"]);
    expect(check(pkg(), 1)).toEqual(["warn"]);
    expect(check(pkg({ private: true }), 1)).toEqual([]);
    expect(check({}, 1)).toEqual([]);
  });
});
