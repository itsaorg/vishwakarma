// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addEntry, hasEntry } from "../../src/path/entries.js";
import { binFolder, ensureOnPath } from "../../src/path/ensure.js";
import { addToProfile, profileFile, shellFolder } from "../../src/path/shell-profile.js";
import type { Exec } from "../../src/types/index.js";
import { findCommand } from "../../src/util/find-command.js";
import { fakeContext, tempTree } from "../helpers.js";

/** A registry that holds one PATH value and records every script it runs. */
function fakeRegistry(value: string): { exec: Exec; scripts: string[]; read: () => string } {
  let current = value;
  const scripts: string[] = [];
  return {
    scripts,
    read: () => current,
    exec: (_file, args) => {
      const script = Buffer.from(args.at(-1) ?? "", "base64").toString("utf16le");
      scripts.push(script);
      const next = /FromBase64String\("([^"]+)"\)/.exec(script)?.[1];
      if (next) current = Buffer.from(next, "base64").toString("utf8");
      return { code: 0, stdout: next ? "" : current, stderr: "" };
    },
  };
}

describe("PATH entries", () => {
  const env = { UserProfile: "C:\\Users\\Zoë" };

  it("knows a Windows folder in any spelling", () => {
    const value = 'C:\\A;"C:\\Program Files\\B\\";%USERPROFILE%\\.vishwakarma\\bin;;%NOPE%\\x';
    for (const folder of ["c:/a/", "C:\\Program Files\\B", "C:\\Users\\Zoë\\.vishwakarma\\bin"]) {
      expect(hasEntry(value, folder, "win32", env)).toBe(true);
      expect(addEntry(value, folder, "win32", env)).toBe(value);
    }
    expect(hasEntry(value, "C:\\Other", "win32", env)).toBe(false);
  });

  it("puts a new folder first and keeps the rest exactly", () => {
    expect(addEntry("%A%\\x;;C:\\b\\", "C:\\n", "win32")).toBe("C:\\n;%A%\\x;;C:\\b\\");
    expect(addEntry("/usr/bin:/bin", "/n", "linux")).toBe("/n:/usr/bin:/bin");
    expect(addEntry("", "/n", "linux")).toBe("/n");
    expect(hasEntry("/A", "/a", "linux")).toBe(false);
  });
});

describe("shell profile", () => {
  it("writes $HOME for a folder in the home folder", () => {
    expect(shellFolder("/home/me/.vishwakarma/bin", "/home/me", "linux")).toBe(
      "$HOME/.vishwakarma/bin",
    );
    expect(shellFolder("C:\\Users\\me\\.vishwakarma\\bin", "C:\\Users\\me", "win32")).toBe(
      "$HOME/.vishwakarma/bin",
    );
    expect(shellFolder("D:\\tools\\$x", "C:\\Users\\me", "win32")).toBe("/d/tools/\\$x");
    expect(shellFolder("/opt/x", "/home/me", "linux")).toBe("/opt/x");
  });

  it("adds one line once, and starts it on a new line", () => {
    const home = tempTree({ ".bashrc": "alias a=b" });
    const folder = path.join(home, ".vishwakarma", "bin");
    const file = profileFile(home, process.platform === "darwin" ? "linux" : process.platform);
    const platform = process.platform === "darwin" ? "linux" : process.platform;
    expect(addToProfile(folder, home, platform, true)).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("alias a=b");
    expect(addToProfile(folder, home, platform, false)).toBe(true);
    expect(addToProfile(folder, home, platform, false)).toBe(false);
    expect(readFileSync(file, "utf8")).toBe(
      'alias a=b\nexport PATH="$HOME/.vishwakarma/bin:$PATH" # added by vishwakarma\n',
    );
  });

  it("uses .zshrc on macOS", () => {
    expect(path.basename(profileFile("/Users/me", "darwin"))).toBe(".zshrc");
  });
});

describe("ensureOnPath on Windows", () => {
  it("changes only the user PATH, keeps odd characters, and does nothing the second time", () => {
    const before = 'C:\\Zoë\\bin;%USERPROFILE%\\x;C:\\a "b"';
    const registry = fakeRegistry(before);
    const home = tempTree();
    const context = fakeContext({ platform: "win32", home, exec: registry.exec });
    const folder = binFolder(home);

    expect(ensureOnPath(folder, context, true).map((change) => change.changed)).toEqual([
      true,
      true,
    ]);
    expect(registry.read()).toBe(before);
    expect(existsSync(path.join(home, ".bashrc"))).toBe(false);

    ensureOnPath(folder, context, false);
    expect(registry.read()).toBe(`${folder};${before}`);
    expect(ensureOnPath(folder, context, false).every((change) => !change.changed)).toBe(true);
    expect(registry.scripts.join("\n")).not.toMatch(/HKLM|"Machine"/);
  });

  it("stops when PowerShell fails", () => {
    const context = fakeContext({ platform: "win32" });
    expect(() => ensureOnPath("C:\\x", context, false)).toThrow(/PowerShell/);
    expect(existsSync(path.join(context.home, ".bashrc"))).toBe(false);
  });

  it("only edits the shell profile elsewhere", () => {
    const context = fakeContext({ platform: "linux" });
    expect(ensureOnPath("/opt/x", context, false)).toEqual([
      { target: path.join(context.home, ".bashrc"), changed: true },
    ]);
  });
});

describe("findCommand", () => {
  it("skips folders and tries Windows extensions", () => {
    const bin = tempTree({ "tool/x": "", "tool.cmd": "" });
    expect(findCommand({ Path: bin }, "win32", "tool")).toBe(path.join(bin, "tool.cmd"));
    expect(findCommand({}, "win32", "tool")).toBeNull();
  });
});
