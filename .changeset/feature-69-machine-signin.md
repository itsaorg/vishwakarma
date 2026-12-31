---
"@itsaorg/vishwakarma": minor
---

✨ Check and open the sign-ins of the tools

- [✨ Added](#-added)

#### ✨ Added

- ✨ `vk machine signin` shows whether the GitHub CLI, Claude Code, Antigravity and Grok Build are signed in, and opens the sign-in of each one that is not
- ✨ `--check`, `--json` and runs without a terminal only report. The exit code is `2` while a tool is not signed in
- 🔒 The tools do the sign-in themselves, so `vk` never sees a password or a token, and never prints the account
