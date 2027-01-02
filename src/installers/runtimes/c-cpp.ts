// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { findCommand } from "../../util/find-command.js";
import { defineInstaller } from "../define.js";

const GIB = 1024 ** 3;
const APPLE_TOOLS = "https://developer.apple.com/xcode/resources/";

export const cCpp = defineInstaller({
  id: "c-cpp",
  category: "runtimes",
  title: "C and C++",
  about: "Compilers for C and C++",
  parts: ({ cli }) => {
    if (cli.platform !== "win32") {
      return [
        cli.platform === "darwin"
          ? { name: "clang", probes: [["xcode-select", "-p"]], page: APPLE_TOOLS }
          : {
              name: "gcc",
              commands: ["g++", "clang++"],
              packages: { apt: "build-essential", dnf: "gcc-c++", pacman: "gcc" },
              page: "https://gcc.gnu.org/install/binaries.html",
            },
      ];
    }
    if (findCommand(cli.env, cli.platform, "pacman")) {
      return [
        {
          name: "gcc",
          commands: ["g++"],
          packages: { pacman: "mingw-w64-ucrt-x86_64-gcc" },
          sizeBytes: 2 * GIB,
          page: "https://www.msys2.org",
        },
      ];
    }
    return [
      {
        name: "llvm",
        commands: ["clang"],
        paths: ["%ProgramFiles%/LLVM/bin/clang.exe"],
        packages: { winget: "LLVM.LLVM", choco: "llvm", scoop: "llvm" },
        sizeBytes: 4 * GIB,
        page: "https://releases.llvm.org",
      },
      {
        name: "vs-build-tools",
        probes: [
          [
            "%ProgramFiles(x86)%/Microsoft Visual Studio/Installer/vswhere.exe",
            "-products",
            "*",
            "-requires",
            "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
            "-property",
            "installationPath",
          ],
        ],
        packages: { winget: "Microsoft.VisualStudio.BuildTools" },
        // Without a workload, the Build Tools come without a compiler.
        wingetArgs: [
          "--override",
          "--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended",
        ],
        sizeBytes: 8 * GIB,
        page: "https://visualstudio.microsoft.com/visual-cpp-build-tools/",
      },
    ];
  },
  notes: ({ cli }) =>
    cli.platform === "win32" ? ["Windows asks for admin rights to install the Build Tools."] : [],
});
