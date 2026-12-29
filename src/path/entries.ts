// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/** Makes two spellings of one PATH folder equal. */
function normalize(entry: string, platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string {
  let text = entry.trim().replace(/^"(.*)"$/, "$1");
  if (platform === "win32") {
    text = text
      .replace(/%([^%]+)%/g, (whole, name: string) => {
        const key = Object.keys(env).find((item) => item.toUpperCase() === name.toUpperCase());
        return (key && env[key]) ?? whole;
      })
      .replaceAll("/", "\\")
      .toLowerCase();
  }
  return text.replace(/[\\/]+$/, "");
}

/** Tells whether a PATH value already holds a folder. */
export function hasEntry(
  value: string,
  folder: string,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv = {},
): boolean {
  const wanted = normalize(folder, platform, env);
  return value
    .split(platform === "win32" ? ";" : ":")
    .some((entry) => entry !== "" && normalize(entry, platform, env) === wanted);
}

/** Puts a folder first on a PATH value and leaves every other entry exactly as it was. */
export function addEntry(
  value: string,
  folder: string,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv = {},
): string {
  if (hasEntry(value, folder, platform, env)) {
    return value;
  }
  const separator = platform === "win32" ? ";" : ":";
  return value === "" ? folder : `${folder}${separator}${value}`;
}
