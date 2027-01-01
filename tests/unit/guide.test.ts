// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/program.js";
import { guideOff, guideOn, guideStatus } from "../../src/commands/guide.js";
import { askGuide } from "../../src/guide/ask.js";
import { addHook, canHook, removeHook } from "../../src/guide/claude.js";
import { posixScript, powershellScript } from "../../src/guide/files.js";
import { addToProfile, removeFromProfile } from "../../src/guide/profile.js";
import { readLine } from "../../src/guide/read-line.js";
import { findAdvice } from "../../src/guide/rules.js";
import type { CliContext, GuideRepo } from "../../src/types/index.js";
import { exec } from "../../src/util/exec.js";
import { findCommand } from "../../src/util/find-command.js";
import { ownRoot } from "../../src/util/own-package.js";
import { fakeContext, tempTree } from "../helpers.js";

const flowOf = (branch: string) => {
  const [type, name = ""] = branch.split("/");
  return type === "feature" || type === "support" ? ({ type, name } as const) : null;
};
const repo = (branch = "feature/7-login", isMerging = false): GuideRepo => ({
  flowOf,
  current: () => ({ branch, type: flowOf(branch)?.type ?? null }),
  isMerging: () => isMerging,
});
const advise = (line: string, open: GuideRepo | null = repo()) =>
  findAdvice(readLine(line, "/work", false)[0]?.words ?? [], "/work", () => open);

describe("the rules of the guide", () => {
  it.each([
    ["git clone acme/app", "vcs clone acme/app", true],
    [
      "git clone https://x.dev/a.git b --branch main",
      "vcs clone https://x.dev/a.git b --branch main",
      true,
    ],
    ["gh repo clone acme/app", "vcs clone acme/app", true],
    ["git commit -m 'feat: a b'", "git:commit --message feat: a b", true],
    ["git commit", "git:commit --message <message>", false],
    ["git commit -am fix", "git:commit --all --message fix", false],
    ["git commit --file=note.txt", "git:commit --file note.txt", true],
    ["git pull", "git:pull", true],
    ["git push", "gf:feature:publish", false],
    ["git push -u origin feature/7-login", "gf:feature:publish", false],
    ["git switch -c feature/8-logout", "gf:feature:start 8-logout", false],
    ["git checkout -b support/1.x", "gf:support:start 1.x <from>", false],
    ["git.exe push origin HEAD", "gf:feature:publish", false],
    ["gh pr create --fill", "gf:feature:publish --body-file <file>", false],
    ["gh pr merge 12 --squash", "gh:pr:review:merge 12 --body-file <file>", false],
    ["gh issue create", "gh:issue:create --title <title> --body-file <file>", false],
    ["gh issue comment 4 --body hi", "gh:comment:create 4 --body-file <file>", false],
  ])("%s", (line, vk, exact) => {
    const advice = advise(line);
    expect(advice?.vk.join(" ")).toBe(vk);
    expect(advice?.exact).toBe(exact);
  });

  it.each([
    "git status",
    "git log --oneline",
    "git diff",
    "git stash push",
    "git clone --depth 1 acme/app",
    "git clone",
    "git commit --amend",
    "git commit -F -",
    "git commit src/a.ts",
    "git push --force-with-lease",
    "git push origin v1.2.0",
    "git push origin feature/other",
    "git pull --rebase",
    "git switch develop",
    "git switch -c spike",
    "git checkout -b feature/9 origin/main",
    "git checkout -- src/a.ts",
    "git -c user.name=x commit -m a",
    "gh pr view 3",
    "gh pr merge 3 --auto",
    "gh repo view",
    "gh api user",
    "command git commit -m a",
    "vk git:commit -m a",
    "constructor",
    "git constructor",
  ])("lets this pass: %s", (line) => {
    expect(advise(line)).toBeNull();
  });

  it("only guides a clone outside a repo of vk, and nothing during a merge", () => {
    expect(advise("git commit -m a", null)).toBeNull();
    expect(advise("git clone acme/app", null)).not.toBeNull();
    expect(advise("git commit -m a", repo("feature/1", true))).toBeNull();
    expect(advise("git push", repo("develop"))).toBeNull();
    expect(advise("gh pr create", repo("spike"))).toBeNull();
  });

  it("looks at the folder that -C names", () => {
    const seen: string[] = [];
    const words = ["git", "-C", "api", "commit", "-m", "a"];
    const advice = findAdvice(words, path.resolve("work"), (folder) => {
      seen.push(folder);
      return repo();
    });
    expect(seen).toEqual([path.resolve("work", "api")]);
    expect(advice).toMatchObject({ exact: false, folder: seen[0] });
    expect(
      findAdvice(["git", "-C", "x", "clone", "a/b"], path.resolve("work"), () => null),
    ).toBeNull();
  });
});

describe("reading a line", () => {
  const words = (line: string, isPowerShell = false) =>
    readLine(line, "/work", isPowerShell).map((command) => command.words.join(" "));

  it("finds each command, and only what really runs", () => {
    expect(words("npm test && git push; A=1 git commit -m 'x; git push' | cat")).toEqual([
      "npm test",
      "git push",
      "git commit -m x; git push",
      "cat",
    ]);
    expect(words("if true; then git push; fi # git pull")).toEqual(["true", "git push", "fi"]);
    expect(words("cat > a <<'EOF'\ngit push\nEOF\necho done")).toEqual(["cat > a", "echo done"]);
    expect(words(`git commit -m "$(cat <<'EOF'\nIt's done\nEOF\n)"`)).toHaveLength(1);
    expect(words("git commit \\\n  -m a")).toEqual(["git commit -m a"]);
    expect(words("echo 'open")).toEqual([]);
  });

  it("reads PowerShell too", () => {
    expect(words("$x = @'\ngit push\n'@\ngit pull", true)).toEqual(["$x = text", "git pull"]);
    expect(words('git -C C:\\work commit -m "a `"b`""', true)).toEqual([
      'git -C C:\\work commit -m a "b"',
    ]);
  });

  it("follows cd, and gives up on a folder it cannot know", () => {
    const folders = (line: string) =>
      readLine(line, path.resolve("work"), false).map(({ cwd }) => cwd);
    expect(folders("cd api && git push")).toEqual([path.resolve("work", "api")]);
    expect(folders("git pull; cd $DIR && git push")).toEqual([path.resolve("work")]);
    expect(folders("cd ~/x; git push")).toEqual([]);
  });
});

describe("the files of the guide", () => {
  it.each([
    ["", "an empty file"],
    ["alias a=b\n", "a file"],
    ["alias a=b", "a file without a last line break"],
    ["\uFEFF$a = 1\r\n\r\n", "a file from Windows"],
  ])("gives a profile back as it was: %j", (text) => {
    const file = path.join(tempTree({ profile: text }), "profile");
    addToProfile(file);
    addToProfile(file);
    const added = readFileSync(file, "utf8");
    expect(added.match(/guide\.sh"; fi/g)).toHaveLength(1);
    removeFromProfile(file);
    expect(readFileSync(file, "utf8")).toBe(text);
    // Somebody else adds a line while the guide is on.
    writeFileSync(file, `${added}later\n`);
    removeFromProfile(file);
    const joint = text === "" || text.endsWith("\n") ? "" : "\n";
    expect(readFileSync(file, "utf8")).toBe(`${text}${joint}later\n`);
  });

  it("removes a file that only the guide needed", () => {
    const folder = tempTree();
    const profile = path.join(folder, "new", "profile.ps1");
    addToProfile(profile);
    removeFromProfile(profile);
    const settings = path.join(folder, "settings.json");
    addHook(settings, "/vk/main.js");
    removeHook(settings);
    expect([existsSync(profile), existsSync(settings)]).toEqual([false, false]);
  });

  it.each([
    { model: "x" },
    {
      hooks: {
        PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "a" }] }],
        Stop: [],
      },
    },
  ])("gives the settings of Claude Code back as they were", (value) => {
    for (const text of [`${JSON.stringify(value, null, 2)}\n`, JSON.stringify(value, null, "\t")]) {
      const file = path.join(tempTree({ s: text }), "s");
      addHook(file, "/old/main.js");
      addHook(file, "/vk/main.js");
      const now = readFileSync(file, "utf8");
      expect(now).not.toContain("/old/");
      expect(now.match(/"\/vk\/main\.js"/g)).toHaveLength(4);
      expect(JSON.parse(now)).toMatchObject({ ...(value.model ? value : {}) });
      removeHook(file);
      expect(readFileSync(file, "utf8")).toBe(text);
    }
  });

  it("does not touch settings that it cannot read", () => {
    const broken = tempTree({ a: "{ // note", b: { hooks: { PreToolUse: "x" } } });
    expect([canHook(path.join(broken, "a")), canHook(path.join(broken, "b"))]).toEqual([
      false,
      false,
    ]);
  });
});

/** A home folder, with this copy of vk as the one of the machine. */
function home(overrides: Partial<CliContext> = {}, policy = "RemoteSigned") {
  const folder = tempTree({
    ".bashrc": "alias a=b\n",
    ".claude/settings.json": `{\n  "model": "x"\n}\n`,
  });
  const modules = tempTree({ "@itsaorg/.keep": "" });
  symlinkSync(ownRoot, path.join(modules, "@itsaorg", "vishwakarma"), "junction");
  const profile = path.join(folder, "Documents", "profile.ps1");
  const PATH = tempTree({
    "npm.cmd": "",
    "node_modules/npm/bin/npm-cli.js": "",
    powershell: "",
  });
  const context = fakeContext({
    home: folder,
    env: { PATH },
    exec: (_file, args) => ({
      code: 0,
      stdout: args.includes("root") ? modules : `${profile}\r\n${policy}\r\n`,
      stderr: "",
    }),
    ...overrides,
  });
  return {
    context,
    folder,
    profile,
    read: (name: string) => readFileSync(path.join(folder, name), "utf8"),
  };
}

const FLAGS = { yes: true, json: false, dryRun: false, verbose: false };
const never = () => Promise.reject(new Error("must not ask"));

describe("vk guide", () => {
  it("goes on everywhere, and off again without a trace", async () => {
    const { context, folder, profile, read } = home();
    await guideOn(context, { ...FLAGS, dryRun: true }, never);
    expect(existsSync(path.join(folder, ".vishwakarma"))).toBe(false);
    await expect(guideOn(context, { ...FLAGS, yes: false }, never)).rejects.toThrow(/--yes/);
    await guideOn(context, FLAGS, never);
    expect(read(".bashrc")).toContain("guide.sh");
    expect(read(".claude/settings.json")).toContain('"hook"');
    expect(readFileSync(profile, "utf8")).toContain("guide.ps1");
    expect(guideStatus(context).text.filter((line) => line.includes("on"))).toHaveLength(3);
    await guideOff(context, FLAGS, never);
    expect(read(".bashrc")).toBe("alias a=b\n");
    expect(read(".claude/settings.json")).toBe(`{\n  "model": "x"\n}\n`);
    expect(existsSync(profile)).toBe(false);
    expect(existsSync(path.join(folder, ".vishwakarma", "guide.sh"))).toBe(false);
    expect((await guideOff(context, FLAGS, never)).text).toEqual(["The guide is off."]);
  });

  it("leaves a PowerShell alone that may not load a profile", async () => {
    const { context, profile } = home({}, "Restricted");
    const { warnings } = await guideOn(context, FLAGS, never);
    expect(warnings).toEqual([expect.stringContaining("Set-ExecutionPolicy")]);
    expect(existsSync(profile)).toBe(false);
  });

  it("refuses the copy of a repo", async () => {
    const { context } = home({ exec: () => ({ code: 0, stdout: tempTree(), stderr: "" }) });
    await expect(guideOn(context, FLAGS, never)).rejects.toThrow(/npm install --global/);
  });
});

describe("answering", () => {
  const CONFIG = { ".vishwakarma/vk.json": { name: "app" } };
  /** A real repo of vk on a feature branch, with the guide on. */
  function setup(overrides: Partial<CliContext> = {}) {
    const cwd = tempTree(CONFIG);
    exec("git", ["init", "--quiet", "--initial-branch=feature/7-login"], cwd);
    const ran: string[][] = [];
    const context = fakeContext({
      cwd,
      exec,
      home: tempTree({ ".vishwakarma/guide.sh": "" }),
      run: (command) => {
        ran.push(command.slice(2));
        return 0;
      },
      ...overrides,
    });
    const ask = (args: string[], yes = true) =>
      askGuide(args, context, () => Promise.resolve(yes), "/vk/main.js");
    const hook = (command: string, tool_name = "Bash") => {
      context.stdin = () => JSON.stringify({ tool_name, tool_input: { command }, cwd });
      return ask(["hook"]);
    };
    return { context, ran, ask, hook, cwd };
  }

  it("stops Claude Code, and names the vk command", async () => {
    const { context, hook } = setup();
    expect(await hook("npm test && git push")).toBe(2);
    expect(context.err()).toContain("vk gf:feature:publish");
    expect(context.err()).not.toContain("skip");
    expect(await hook("git status")).toBe(0);
    expect(await hook("cd / && git push")).toBe(0);
    expect(await hook("git pull", "PowerShell")).toBe(2);
  });

  it("runs the vk version for a person who says yes", async () => {
    const { ask, ran } = setup({ interactive: true });
    expect(await ask(["check", "--", "git", "commit", "-m", "a b"])).toBe(3);
    expect(ran).toEqual([["git:commit", "--message", "a b"]]);
    expect(await ask(["check", "--", "git", "commit", "-m", "a"], false)).toBe(2);
    const line = (text: string) => Buffer.from(text).toString("base64");
    expect(await ask(["check", "--line", line("git pull; git status")])).toBe(2);
    expect(await ask(["check", "--line", line("git pull")])).toBe(3);
    expect(ran).toHaveLength(2);
  });

  it("lets everything run in CI, when it is off, and when something breaks", async () => {
    const push = ["check", "--", "git", "push"];
    expect(await setup().ask(push)).toBe(2);
    expect(await setup({ env: { PATH: "", CI: "1" } }).ask(push)).toBe(0);
    expect(await setup({ home: tempTree() }).ask(push)).toBe(0);
    expect(await setup({ stdin: () => "{" }).ask(["hook"])).toBe(0);
    const { context, cwd } = setup();
    writeFileSync(path.join(cwd, ".vishwakarma", "vk.json"), "{");
    expect(await runCli(["guide", ...push], context)).toBe(0);
  });
});

describe("the scripts of the guide", () => {
  /** A vk that answers with the code in the last argument, and a git that says what it got. */
  const main = path.join(
    tempTree({ "main.js": "process.exit(Number(/x(\\d)/.exec(process.argv.at(-1))?.[1] ?? 0))" }),
    "main.js",
  );
  const bash = findCommand(process.env, process.platform, "bash");
  const isWsl = /system32/i.test(bash ?? "");

  it.runIf(bash && !isWsl)("stops, replaces or passes a command in Bash", () => {
    const folder = tempTree({
      "guide.sh": posixScript(main),
      "bin/git": '#!/bin/sh\necho "git:$*"\n',
    });
    chmodSync(path.join(folder, "bin", "git"), 0o755);
    const script = [
      // The tests can run in CI themselves.
      "unset CI",
      'PATH="$PWD/bin:$PATH"',
      ". ./guide.sh",
      "git status -- 'a b'",
      "git commit x0; echo $?",
      "git commit x2; echo $?",
      "git commit x3; echo $?",
      "command git commit x2",
      "sh -c 'git commit x2'",
      "CI=1; git commit x2",
    ].join("\n");
    const env = exec(bash ?? "", ["--norc", "-i", "-c", script], folder);
    expect(env.stdout.trim().split(/\r?\n/)).toEqual([
      "git:status -- a b",
      "git:commit x0",
      "0",
      "2",
      "0",
      "git:commit x2",
      "git:commit x2",
      "git:commit x2",
    ]);
    const quiet = exec(bash ?? "", ["--norc", "-c", ". ./guide.sh; type -t git"], folder);
    expect(quiet.stdout.trim()).toBe("file");
  });

  it.runIf(process.platform === "win32")(
    "stops, replaces or passes a line in PowerShell",
    () => {
      const folder = tempTree({
        "main.js":
          "const line = Buffer.from(process.argv.at(-1), 'base64').toString(); process.exit(Number(/x(\\d)/.exec(line)?.[1] ?? 0))",
      });
      writeFileSync(
        path.join(folder, "guide.ps1"),
        `\uFEFF${powershellScript(path.join(folder, "main.js"))}`,
      );
      mkdirSync(path.join(folder, "home"));
      writeFileSync(
        path.join(folder, "try.ps1"),
        `function global:PSConsoleHostReadLine { $script:next }
. "$PSScriptRoot/guide.ps1"
. "$PSScriptRoot/guide.ps1"
$env:CI = ''
foreach ($line in 'git status -- a', 'git commit -m "x0"', 'git commit x2', 'git commit x3', 'command git commit x2', 'echo x2') {
  $script:next = $line
  Write-Output "[$(PSConsoleHostReadLine)]"
}`,
      );
      const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "try.ps1"];
      const { stdout } = exec("powershell.exe", args, folder);
      expect(stdout.trim().split(/\r?\n/)).toEqual([
        "[git status -- a]",
        '[git commit -m "x0"]',
        "[]",
        "[]",
        "[git commit x2]",
        "[echo x2]",
      ]);
    },
    30_000,
  );
});
