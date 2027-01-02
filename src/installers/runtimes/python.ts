// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const python = defineInstaller({
  id: "python",
  category: "runtimes",
  title: "Python",
  about: "Runs Python programs",
  base: true,
  needs: ["uv"],
  parts: ({ runtimes }) => {
    const wanted = runtimes.python ? [runtimes.python] : [];
    return [
      {
        name: "python",
        // Any system Python will do, unless the repo asks for a version.
        probes: [
          ["uv", "python", "find", ...wanted],
          ...(wanted.length === 0
            ? ([
                ["python3", "--version"],
                ["python", "--version"],
              ] satisfies [string, ...string[]][])
            : []),
        ],
        uv: {
          install: ["python", "install", ...wanted],
          update: ["python", "upgrade", ...wanted],
        },
        page: "https://docs.astral.sh/uv/guides/install-python/",
      },
    ];
  },
});
