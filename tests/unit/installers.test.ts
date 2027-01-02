// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isXaiGrok } from "../../src/installers/ai-agents/is-xai-grok.js";
import { catalog } from "../../src/installers/apps/catalog.js";
import { expandPath, locate } from "../../src/installers/find-part.js";
import { getInstaller, INSTALLERS, selectInstallers } from "../../src/installers/registry.js";
import { runInstallers } from "../../src/installers/run.js";
import { managerCommand, MANAGERS } from "../../src/provisioner/managers.js";
import type {
  CliContext,
  GlobalOptions,
  InstallContext,
  PackageManager,
} from "../../src/types/index.js";
import { fakeContext, tempTree } from "../helpers.js";

// Apps on the machine that runs the tests must not count.
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return {
    ...fs,
    existsSync: (file: string) => !/^[\\/](Applications|opt)\b/.test(file) && fs.existsSync(file),
  };
});

const GIB = 1024 ** 3;
const options: GlobalOptions = { yes: true, json: false, dryRun: false, verbose: false };
const MANAGER_CASES = MANAGERS.map((item) => [item.platform, item.id, item] as const);

/** A machine with one fake package manager that remembers what it installed. */
function machine(
  manager: PackageManager | null,
  platform: NodeJS.Platform = manager?.platform ?? "linux",
  overrides: Partial<InstallContext> = {},
  cliOverrides: Partial<CliContext> = {},
) {
  const installed = new Set<string>();
  const ran: string[][] = [];
  const bin = tempTree(manager ? { [managerCommand(manager.id)]: "" } : {});
  const isQuery = (command: string[], name: string) =>
    manager?.query(name).join(" ") === command.join(" ");
  const cli = fakeContext({
    platform,
    isRoot: true,
    env: { PATH: bin },
    exec: (file, args) => {
      const known = [...installed].some((name) => isQuery([file, ...args], name));
      return { code: known ? 0 : 1, stdout: known ? "installed" : "", stderr: "" };
    },
    run: (command) => {
      ran.push(command);
      if (manager && command[0] !== "npm") {
        const name = command[manager.install("?").indexOf("?")];
        if (name) installed.add(name);
      }
      return 0;
    },
    ...cliOverrides,
  });
  const context: InstallContext = {
    cli,
    options,
    confirm: () => Promise.resolve(true),
    runtimes: {},
    modelTier: 24,
    arch: "x64",
    freeBytes: () => 500 * GIB,
    ...overrides,
  };
  return { context, cli, installed, ran, bin };
}

// A drive letter holds the colon that separates PATH on Linux and macOS.
const onWindows = process.platform === "win32";
const winget = MANAGERS[0] as PackageManager;
const apt = MANAGERS.find(({ id }) => id === "apt") as PackageManager;

describe("registry", () => {
  it("has one file per tool, named after its id, in the folder of its category", () => {
    for (const { id, category } of INSTALLERS.filter((item) => !catalog.includes(item))) {
      expect(existsSync(path.join("src/installers", category, `${id}.ts`)), id).toBe(true);
    }
    expect(new Set(INSTALLERS.map(({ id }) => id)).size).toBe(INSTALLERS.length);
  });

  it("covers every tool in the plan", () => {
    expect(INSTALLERS.map(({ id }) => id).sort()).toEqual(
      [
        ...["git", "git-flow", "gh", "github-desktop", "node", "uv", "python", "rust", "c-cpp"],
        ...["docker", "docker-compose", "docker-desktop", "wrangler", "doctl", "claude-cli"],
        ...["agy-cli", "grok-build"],
        ...["barbarik", "vishwakarma", ...catalog.map(({ id }) => id)],
        ...["claude-desktop", "agy-desktop", "grok-bot", "grok-desktop", "vscode", "postman"],
        ...["mongodb-compass", "brave", "blender", "davinci-resolve", "kaggle", "local-llm"],
        ...["local-image-gen", "local-video-gen", "local-media-edit", "local-audio-gen"],
      ].sort(),
    );
  });

  it("installs only the base set unless more is asked for", () => {
    const ids = (profile: "none" | "base" | "full", extra: string[] = []) =>
      selectInstallers(profile, extra).map(({ id }) => id);
    expect(ids("base")).toEqual(["node", "git", "git-flow", "gh", "uv", "python", "barbarik"]);
    expect(ids("base", ["rust"])).toContain("rust");
    expect(ids("none", ["kaggle"])).toEqual(["uv", "kaggle"]);
    const full = ids("full");
    expect(full).toHaveLength(INSTALLERS.length - catalog.length - 5);
    for (const id of ["vishwakarma", "claude-desktop", "agy-desktop", "wrangler", "doctl"]) {
      expect(full).not.toContain(id);
    }
    expect(full).toEqual(expect.arrayContaining(["claude-cli", "agy-cli"]));
    expect(ids("none", ["wrangler"])).toEqual(["node", "wrangler"]);
    expect(ids("none", ["doctl"])).toEqual(["doctl"]);
    expect(ids("none", ["claude-desktop"])).toEqual(["claude-desktop"]);
    expect(ids("none", ["vlc"])).toEqual(["vlc"]);
  });

  it("names the known tools when an id is wrong", () => {
    expect(() => getInstaller("nope")).toThrow(/no installer called "nope".*git-flow/);
  });

  it("never reads a token file", () => {
    const folder = path.resolve("src/installers");
    const files = readdirSync(folder, { recursive: true, encoding: "utf8" });
    const code = files
      .filter((file) => file.endsWith(".ts"))
      .map((file) => readFileSync(path.join(folder, file), "utf8"))
      .join("\n");
    expect(code).not.toMatch(/_TOKEN|API_KEY|\.npmrc|hosts\.yml/);
    expect(code.match(/kaggle\.json/g)).toHaveLength(1);
  });
});

describe.each(MANAGER_CASES.filter(([platform]) => !onWindows || platform === "win32"))(
  "on %s with %s",
  (_platform, id, manager) => {
    const packaged = INSTALLERS.flatMap((installer) =>
      installer
        .detect(machine(manager).context)
        .map((part) => [installer.id, part.name, installer] as const),
    );

    it.each(packaged)("installs %s (%s) once, then finds it", async (_id, name, installer) => {
      const { context, ran, installed } = machine(manager);
      const pick = async (run: Promise<{ name: string; status: string; detail: string }[]>) =>
        (await run).find((part) => part.name === name);
      // A dry run changes nothing and says what would happen.
      const dry = { ...context, options: { ...options, dryRun: true } };
      dry.cli = { ...context.cli, fetch: () => Promise.resolve(new Response("echo hi")) };
      expect((await pick(installer.install(dry)))?.status).toMatch(/planned|manual/);
      expect(ran).toEqual([]);

      const first = await pick(installer.install(context));
      if (first?.status !== "installed" || installed.size === 0) {
        return;
      }
      const count = ran.length;
      expect((await pick(installer.install(context)))?.status).toBe("present");
      expect(ran.length).toBe(count);
      expect((await pick(installer.update(context)))?.status).toBe("updated");
      expect(installer.verify(context).some((part) => part.detail.includes(id))).toBe(true);
    });
  },
);

describe("installing", () => {
  it("skips a tool that is already on PATH", async () => {
    const { context, ran, bin } = machine(winget);
    context.cli.env = { PATH: `${bin};${tempTree({ "gh.exe": "" })}` };
    const [result] = await runInstallers([getInstaller("gh")], "install", context);
    expect(result).toMatchObject({ status: "present", notes: [] });
    expect(ran).toEqual([]);
  });

  it("adds the C++ workload to the Build Tools", async () => {
    const { context, ran } = machine(winget);
    const [result] = await runInstallers([getInstaller("c-cpp")], "install", context);
    expect(result?.parts.map((part) => part.status)).toEqual(["installed", "installed"]);
    expect(ran[1]?.join(" ")).toMatch(/BuildTools .*--override .*Workload\.VCTools/);
  });

  it("uses UCRT64 gcc when pacman is there", async () => {
    const { context, ran, bin } = machine(winget);
    context.cli.env = { PATH: `${bin};${tempTree({ "pacman.exe": "" })}` };
    await runInstallers([getInstaller("c-cpp")], "install", context);
    expect(ran).toEqual([["pacman", "-S", "--needed", "--noconfirm", "mingw-w64-ucrt-x86_64-gcc"]]);
  });

  it.skipIf(onWindows)("keeps going after a failure, and reports it", async () => {
    const { context } = machine(apt, "linux", {}, { run: () => 100 });
    const results = await runInstallers(
      selectInstallers("none", ["git", "gh"]),
      "install",
      context,
    );
    expect(results.map(({ status }) => status)).toEqual(["failed", "failed"]);
    expect(results[0]?.parts[0]?.detail).toMatch(
      /apt-get install -y git failed with exit code 100/,
    );
    const gone = machine(apt, "linux", {}, { run: () => null });
    const [result] = await runInstallers([getInstaller("git")], "install", gone.context);
    expect(result?.parts[0]?.detail).toMatch(/did not start/);
  });

  it("refuses a tool that does not fit on the disk", async () => {
    const { context, ran } = machine(winget, "win32", { freeBytes: () => 6 * GIB });
    const [result] = await runInstallers([getInstaller("docker-desktop")], "install", context);
    expect(result).toMatchObject({ status: "failed" });
    expect(result?.parts[0]?.detail).toMatch(/Not enough disk space/);
    expect(ran).toEqual([]);
  });

  it("shows the Docker Desktop licence note once", async () => {
    const { context } = machine(winget);
    const desktop = getInstaller("docker-desktop");
    const results = await runInstallers([desktop, desktop], "install", context);
    const notes = results.flatMap((result) => result.notes);
    expect(notes.filter((note) => note.includes("desktop-license"))).toHaveLength(1);
  });

  it("skips local video below 12 GB of video memory", async () => {
    const { context, ran } = machine(winget, "win32", { modelTier: 8 });
    const [result] = await runInstallers([getInstaller("local-video-gen")], "install", context);
    expect(result).toMatchObject({ status: "skipped", parts: [] });
    expect(result?.notes[0]).toMatch(/needs 12 GB/);
    expect(ran).toEqual([]);
  });

  it.each([
    [0, "--cpu"],
    [4, "--lowvram"],
    [8, "SDXL-Turbo"],
  ] as const)("gives image advice for the %i GB tier", async (modelTier, advice) => {
    const { context } = machine(winget, "win32", { modelTier });
    const [result] = await runInstallers([getInstaller("local-image-gen")], "install", context);
    expect(result?.notes[0]).toContain(advice);
  });

  it("opens the DaVinci Resolve page only for a person", async () => {
    const page = "https://www.blackmagicdesign.com/products/davinciresolve";
    const resolve = [getInstaller("davinci-resolve")];
    const agent = machine(null, "linux");
    expect((await runInstallers(resolve, "install", agent.context))[0]?.status).toBe("manual");
    expect(agent.ran).toEqual([]);
    for (const [platform, opener] of [
      ["linux", "xdg-open"],
      ["darwin", "open"],
      ["win32", "rundll32.exe"],
    ] as const) {
      const person = machine(null, platform, {}, { interactive: true });
      await runInstallers(resolve, "install", person.context);
      expect(person.ran.map((command) => [command[0], command.at(-1)])).toEqual([[opener, page]]);
    }
  });
});

describe.skipIf(onWindows)("tools from uv", () => {
  const withUv = (platform: NodeJS.Platform = "linux") => {
    const setup = machine(null, platform);
    const file = path.join(setup.cli.home, ".local/bin", platform === "win32" ? "uv.exe" : "uv");
    const home = tempTree({ [path.relative(setup.cli.home, file)]: "" });
    setup.context.cli = { ...setup.cli, home };
    return { ...setup, home, uv: path.join(home, path.relative(setup.cli.home, file)) };
  };

  it("finds uv right after its install, and puts its programs on PATH", async () => {
    const { context, ran, home, uv } = withUv();
    const [result] = await runInstallers([getInstaller("kaggle")], "install", context);
    expect(result).toMatchObject({ status: "installed" });
    expect(result?.notes[0]).toMatch(/kaggle\.json/);
    expect(ran).toEqual([[uv, "tool", "install", "kaggle"]]);
    expect(readFileSync(path.join(home, ".bashrc"), "utf8")).toContain(".local/bin");
  });

  it("installs the Python version the repo asks for", async () => {
    const { context, ran, uv } = withUv();
    context.runtimes = { python: "3.13" };
    await runInstallers([getInstaller("python")], "install", context);
    expect(ran).toEqual([[uv, "python", "install", "3.13"]]);
  });

  it("updates through uv, and says so when uv is missing", async () => {
    const { context, ran, uv, home } = withUv();
    context.cli.env = { PATH: tempTree({ kaggle: "" }) };
    await runInstallers([getInstaller("kaggle")], "update", context);
    expect(ran).toEqual([[uv, "tool", "upgrade", "kaggle"]]);
    expect(existsSync(home)).toBe(true);
    const bare = machine(null);
    const [result] = await runInstallers([getInstaller("kaggle")], "install", bare.context);
    expect(result?.parts[0]?.detail).toMatch(/uv was not found/);
    bare.context.cli.env = { PATH: tempTree({ kaggle: "" }) };
    const [other] = await runInstallers([getInstaller("kaggle")], "update", bare.context);
    expect(other).toMatchObject({ status: "manual" });
  });
});

describe.skipIf(onWindows)("Docker Compose from GitHub Releases", () => {
  const body = "compose";
  const digest = `sha256:${createHash("sha256").update(body).digest("hex")}`;
  const serve =
    (assets: object[]): typeof fetch =>
    (url) =>
      Promise.resolve(
        (url instanceof Request ? url.url : String(url)).startsWith("https://api.github.com/")
          ? Response.json({ tag_name: "v5", assets })
          : new Response(body),
      );
  const asset = {
    name: "docker-compose-linux-x86_64",
    browser_download_url: "https://github.com/docker/compose/file",
    digest,
  };
  const install = (assets: object[], action: "install" | "update" = "install") => {
    const setup = machine(apt, "linux", {}, { fetch: serve(assets) });
    return {
      ...setup,
      run: () => runInstallers([getInstaller("docker-compose")], action, setup.context),
    };
  };

  it("installs and updates the checked file", async () => {
    const { run, cli, context } = install([asset]);
    expect((await run())[0]).toMatchObject({ status: "installed" });
    expect(readFileSync(path.join(cli.home, ".vishwakarma/bin/docker-compose"), "utf8")).toBe(body);
    const again = await runInstallers([getInstaller("docker-compose")], "update", context);
    expect(again[0]?.status).toBe("updated");
  });

  it("moves the copy of vk 0.2 to the new folder with an update", async () => {
    const { run, cli } = install([asset], "update");
    const old = path.join(cli.home, ".devenv/bin/docker-compose");
    mkdirSync(path.dirname(old), { recursive: true });
    writeFileSync(old, "old", { mode: 0o755 });
    expect((await run())[0]?.status).toBe("updated");
    expect(existsSync(old)).toBe(false);
    expect(readFileSync(path.join(cli.home, ".vishwakarma/bin/docker-compose"), "utf8")).toBe(body);
  });

  it.each([
    ["without a checksum", [{ ...asset, digest: null }], /no valid SHA-256/],
    ["with a wrong checksum", [{ ...asset, digest: "0".repeat(64) }], /wrong checksum/],
    ["that is not in the release", [], /has no docker-compose-linux-x86_64/],
  ])("refuses a file %s", async (_name, assets, message) => {
    const { run, cli } = install(assets);
    expect((await run())[0]?.parts[0]?.detail).toMatch(message);
    expect(existsSync(path.join(cli.home, ".vishwakarma/bin/docker-compose"))).toBe(false);
  });

  it("falls back to the page on an unknown processor", async () => {
    const { run, context } = install([asset]);
    context.arch = "riscv64";
    expect((await run())[0]?.status).toBe("manual");
  });
});

describe("vendor scripts", () => {
  const scripted = (confirm: boolean, extra: Partial<GlobalOptions> = {}) =>
    machine(
      null,
      "linux",
      { confirm: () => Promise.resolve(confirm), options: { ...options, ...extra } },
      { interactive: true, fetch: () => Promise.resolve(new Response("#!/bin/sh\necho hi\n")) },
    );

  it("answers rustup's own question, because vk has already asked", async () => {
    const { context, ran } = scripted(true, { yes: false });
    const [result] = await runInstallers([getInstaller("rust")], "install", context);
    expect(result?.status).toBe("installed");
    expect(ran[0]?.[0]).toBe("sh");
    expect(ran[0]?.at(-1)).toBe("-y");
  });

  it("runs nothing when the person says no", async () => {
    const { context, ran } = scripted(false, { yes: false });
    const [result] = await runInstallers([getInstaller("claude-cli")], "install", context);
    expect(result?.parts[0]?.detail).toMatch(/chose not to run/);
    expect(ran).toEqual([]);
  });
});

describe("updating", () => {
  it("treats winget's no-newer-version answer as up to date, and other codes as failures", async () => {
    for (const [code, status] of [
      [2316632107, "present"],
      [5, "failed"],
    ] as const) {
      const { context, installed } = machine(winget, "win32", {}, { run: () => code });
      installed.add("GitHub.cli");
      const [result] = await runInstallers([getInstaller("gh")], "update", context);
      expect(result?.status).toBe(status);
    }
  });

  /** Updates a tool with a winget that ends with these codes, one after the other. */
  const updateWith = async (id: string, name: string, codes: number[], users = "") => {
    const folder = tempTree({ "cmd/git.exe": "" });
    const { context, installed, bin } = machine(winget, "win32");
    installed.add(name);
    const ran: string[][] = [];
    const said: string[] = [];
    const asked: string[] = [];
    const { exec } = context.cli;
    Object.assign(context.cli, {
      env: { PATH: id === "git" ? `${bin};${path.join(folder, "cmd")}` : bin },
      progress: (text: string) => said.push(text),
      run: (command: string[]) => codes[ran.push(command) - 1] ?? 0,
      exec: (file: string, args: string[], cwd: string) => {
        if (file !== "powershell.exe") return exec(file, args, cwd);
        asked.push(args.at(-1) ?? "");
        return { code: 0, stdout: users, stderr: "" };
      },
    });
    const [result] = await runInstallers([getInstaller(id)], "update", context);
    return { part: result?.parts[0], ran, said, asked, folder };
  };

  it.runIf(onWindows)("names the programs that use Git when its installer stops", async () => {
    const busy = await updateWith("git", "Git.Git", [2316632070], "bash\r\ngit\r\n");
    expect(busy.part).toMatchObject({ status: "failed" });
    expect(busy.part?.detail).toMatch(/bash, git\. Close them.*0x8a150006/);
    expect(busy.asked[0]).toContain(`'${busy.folder}\\'`);
    expect(busy.ran).toHaveLength(1);
    const gone = await updateWith("git", "Git.Git", [-1978335226]);
    expect(gone.part?.detail).toMatch(/most likely.*Close terminals.*0x8a150006/);
  });

  it("names the programs that loaded a part of an app", async () => {
    const name = "OBSProject.OBSStudio";
    const busy = await updateWith("obs-studio", name, [0x8a150111], "brave\r\n");
    expect(busy.part?.detail).toMatch(/These programs use it: brave\. Close them.*0x8a150111/);
    expect(busy.asked[0]).toContain("Modules");
    const unknown = await updateWith("obs-studio", name, [0x8a150111]);
    expect(unknown.part?.detail).toMatch(/An open program uses it/);
  });

  it("tries a download once more, and then blames the connection", async () => {
    const back = await updateWith("gh", "GitHub.cli", [0x80072ee2, 0]);
    expect(back.part?.status).toBe("updated");
    expect(back.said.join()).toContain("Trying once more");
    const down = await updateWith("gh", "GitHub.cli", [0x80072ee2, 0x80072ee2, 0]);
    expect(down.ran).toHaveLength(2);
    expect(down.part?.detail).toMatch(/server did not answer.*internet.*0x80072ee2/);
    expect(down.part?.detail).not.toMatch(/close/i);
  });

  it("asks to close an app only when winget says that it is open", async () => {
    const open = await updateWith("gh", "GitHub.cli", [0x8a150101]);
    expect(open.part?.detail).toMatch(/Close that program/);
    const stopped = await updateWith("gh", "GitHub.cli", [0x8a150006]);
    expect(stopped.part?.detail).toMatch(/installer stopped/);
    expect(stopped.part?.detail).not.toMatch(/close/i);
    expect(stopped.asked).toEqual([]);
  });

  it("says when winget knows a newer version that it cannot install", async () => {
    const answer = (stdout: string) => {
      const { context } = machine(
        winget,
        "win32",
        {},
        { run: () => 2316632107, exec: () => ({ code: 0, stdout, stderr: "" }) },
      );
      return runInstallers([getInstaller("mongodb-compass")], "update", context);
    };
    const table = "Name Id Version Available\r\nMongoDB Compass MongoDB.Compass.Full 1.53.4";
    const [stuck] = await answer(`${table} 1.55.0 winget`);
    expect(stuck?.parts[0]).toMatchObject({ status: "manual" });
    expect(stuck?.parts[0]?.detail).toMatch(/winget has 1\.55\.0, but cannot update this copy/);
    const [current] = await answer(`${table} winget`);
    expect(current?.status).toBe("present");
  });

  it("uses the tool's own updater, or points at its page", async () => {
    const { context, ran, bin } = machine(winget);
    const folder = tempTree({ "claude.exe": "", "gh.exe": "" });
    context.cli.env = { PATH: `${bin};${folder}` };
    const tools = ["claude-cli", "gh", "vscode"].map(getInstaller);
    const results = await runInstallers(tools, "update", context);
    expect(results.map(({ status }) => status)).toEqual(["updated", "manual", "missing"]);
    expect(ran).toEqual([[path.join(folder, "claude.exe"), "update"]]);
  });
});

describe("Barbarik", () => {
  /** A folder as npm leaves it, with a launcher for `brk`. */
  const npmFolder = (name: string) =>
    tempTree({
      "brk.cmd": `"%dp0%\\node_modules\\${name}\\dist\\cli\\main.js"`,
      "npm.cmd": "",
      "node_modules/npm/bin/npm-cli.js": "",
    });
  const act = async (action: "install" | "update", PATH: string) => {
    const { context, ran } = machine(winget, "win32", {}, { env: { PATH } });
    const [result] = await runInstallers([getInstaller("barbarik")], action, context);
    return { result, ran: ran.map((command) => command.slice(2).join(" ")) };
  };
  const command = "install --global --prefer-online @itsaorg/barbarik@latest";

  it("installs it with npm, and says what comes next", async () => {
    const { result, ran } = await act("install", npmFolder("brk-of-somebody-else"));
    expect(ran).toEqual([command]);
    expect(result).toMatchObject({
      status: "installed",
      notes: [expect.stringContaining("brk setup")],
    });
  });

  it("leaves it when it is there, and updates it", async () => {
    const folder = npmFolder("@itsaorg/barbarik");
    expect(await act("install", folder)).toMatchObject({ result: { status: "present" }, ran: [] });
    expect(await act("update", folder)).toMatchObject({
      result: { status: "updated" },
      ran: [command],
    });
  });

  it("does not take the copy of a repo for one of the machine", async () => {
    const root = tempTree({
      "node_modules/.bin/brk.cmd": "node_modules/@itsaorg/barbarik/dist",
    });
    const { result } = await act("update", path.join(root, "node_modules", ".bin"));
    expect(result?.status).toBe("missing");
  });
});

describe("cloud tools", () => {
  it.each(onWindows ? (["win32"] as const) : (["win32", "linux", "darwin"] as const))(
    "installs and updates wrangler with npm on %s",
    async (platform) => {
      const folder = tempTree({
        "npm.cmd": "",
        "node_modules/npm/bin/npm-cli.js": "",
      });
      const setup = machine(null, platform, {}, { env: { PATH: folder } });
      const [installed] = await runInstallers([getInstaller("wrangler")], "install", setup.context);
      const expected = "install --global --prefer-online wrangler@latest";
      const actual = (command: string[]) =>
        (platform === "win32" ? command.slice(2) : command.slice(1)).join(" ");
      expect(installed).toMatchObject({
        status: "installed",
        notes: ["Sign in with: vk machine signin wrangler"],
      });
      expect(setup.ran.map(actual)).toEqual([expected]);

      const exe = platform === "win32" ? "wrangler.exe" : "wrangler";
      const sep = platform === "win32" ? ";" : ":";
      setup.context.cli.env = { PATH: `${folder}${sep}${tempTree({ [exe]: "" })}` };
      const [updated] = await runInstallers([getInstaller("wrangler")], "update", setup.context);
      expect(updated?.status).toBe("updated");
      expect(setup.ran.slice(1).map(actual)).toEqual([expected]);
    },
  );

  it("plans wrangler with npm and doctl per platform", async () => {
    const dry = { ...options, dryRun: true };
    const win = machine(winget, "win32", { options: dry });
    const [winWrangler] = await runInstallers([getInstaller("wrangler")], "install", win.context);
    expect(winWrangler?.parts[0]).toMatchObject({
      status: "planned",
      detail: "npm install --global --prefer-online wrangler@latest",
    });

    const [winDoctl] = await runInstallers([getInstaller("doctl")], "install", win.context);
    expect(winDoctl?.parts[0]).toMatchObject({ status: "planned" });
    expect(winDoctl?.parts[0]?.detail).toContain("DigitalOcean.Doctl");

    const doctlParts = getInstaller("doctl").partsOf(win.context);
    expect(doctlParts[0]?.packages).toEqual({
      winget: "DigitalOcean.Doctl",
      choco: "doctl",
      scoop: "doctl",
      brew: "doctl",
      dnf: "doctl",
      pacman: "doctl",
    });
  });

  it("installs doctl with a package manager and falls back to its page on apt", async () => {
    const win = machine(winget, "win32");
    const [winResult] = await runInstallers([getInstaller("doctl")], "install", win.context);
    expect(winResult).toMatchObject({
      status: "installed",
      notes: ["Sign in with: vk machine signin doctl"],
    });
    expect(win.ran[0]).toContain("DigitalOcean.Doctl");

    const linuxApt = machine(apt, "linux");
    const [aptResult] = await runInstallers([getInstaller("doctl")], "install", linuxApt.context);
    expect(aptResult?.status).toBe("manual");
    expect(aptResult?.parts[0]?.detail).toContain("docs.digitalocean.com/reference/doctl");
    expect(linuxApt.ran).toEqual([]);
  });
});

describe("finding tools", () => {
  it("accepts xAI's grok and refuses the community ones", () => {
    const root = tempTree({
      "a/grok": 'exec node "$basedir/node_modules/@xai-official/grok/bin/grok"',
      "b/grok": 'exec node "$basedir/node_modules/@vibe-kit/grok-cli/dist/index.js"',
      "c/grok": "x".repeat(70_000),
    });
    expect(["a", "b", "c", "d"].map((dir) => isXaiGrok(path.join(root, dir, "grok")))).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it("does not count a removed apt package", async () => {
    const { context } = machine(
      apt,
      "linux",
      {},
      {
        exec: () => ({ code: 0, stdout: "config-files", stderr: "" }),
      },
    );
    const [result] = await runInstallers([getInstaller("blender")], "update", context);
    expect(result?.status).toBe("missing");
  });

  it("fills in the home folder and variables", () => {
    const cli = fakeContext({ env: { LOCALAPPDATA: "/local" }, home: "/home/me" });
    expect(expandPath("~/x", cli)).toBe(path.normalize("/home/me/x"));
    expect(expandPath("%LOCALAPPDATA%/x", cli)).toBe(path.normalize("/local/x"));
    expect(expandPath("%NOPE%/x", cli)).toBeNull();
    const home = tempTree({ ".grok/bin/grok": "" });
    expect(locate({ ...cli, env: {}, home, platform: process.platform }, "grok")).toContain(home);
  });
});
