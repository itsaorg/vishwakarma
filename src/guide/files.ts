// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import { VK_FOLDER } from "../config/files.js";
import { GUIDED } from "./rules.js";

const WORDS = GUIDED.join("|");

/** The two scripts that a shell profile loads. */
export const guideFiles = (home: string): [string, string] => [
  path.join(home, VK_FOLDER, "guide.sh"),
  path.join(home, VK_FOLDER, "guide.ps1"),
];

const NOTE = `# Written by vk guide on. vk guide off removes it.`;

/** For Bash and Zsh. The functions are only in the shell of a person, not in what it starts. */
export function posixScript(main: string): string {
  return `${NOTE}
case $- in *i*) ;; *) return 0 ;; esac
_vk_main='${main.replaceAll("\\", "/").replaceAll("'", "'\\''")}'
_vk_guide() {
  if [ -z "\${CI:-}" ] && [ -f "$_vk_main" ] && command -v node >/dev/null 2>&1; then
    local word code=0
    for word in "$@"; do
      case "$word" in
        ${WORDS})
          command node "$_vk_main" guide check -- "$@" || code=$?
          case $code in 2) return 2 ;; 3) return 0 ;; esac
          break
          ;;
      esac
    done
  fi
  command "$@"
}
# Somebody's own function of that name stays.
typeset -f git >/dev/null 2>&1 || function git { _vk_guide git "$@"; }
typeset -f gh >/dev/null 2>&1 || function gh { _vk_guide gh "$@"; }
`;
}

/**
 * For PowerShell. It reads the typed line before it runs. A function called git would change
 * the arguments of every Git command, because PowerShell drops \`--\` for functions.
 */
export function powershellScript(main: string): string {
  return `${NOTE}
$global:VkGuideMain = '${main.replaceAll("'", "''")}'
function global:Resolve-VkGuideLine([string]$Line) {
  if ($Line -match '^\\s*command\\s+((git|gh)\\s.*)$') { return $Matches[1] }
  if ($env:CI -or $Line -notmatch '\\b(git|gh)(\\.exe)?\\b[\\s\\S]*\\b(${WORDS})\\b') { return $Line }
  if (-not (Test-Path -LiteralPath $global:VkGuideMain)) { return $Line }
  if (-not (Get-Command node -CommandType Application -ErrorAction SilentlyContinue)) { return $Line }
  $before = $global:LASTEXITCODE
  $text = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Line))
  & node $global:VkGuideMain guide check --line $text | Out-Host
  if ($global:LASTEXITCODE -in 2, 3) { return '' }
  $global:LASTEXITCODE = $before
  return $Line
}
if (-not $global:VkGuideRead) {
  $read = Get-Command PSConsoleHostReadLine -CommandType Function -ErrorAction SilentlyContinue
  if ($read) {
    $global:VkGuideRead = $read.ScriptBlock
    function global:PSConsoleHostReadLine {
      $line = & $global:VkGuideRead
      Resolve-VkGuideLine $line
    }
  }
}
`;
}
