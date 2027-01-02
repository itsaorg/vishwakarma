---
"@itsaorg/vishwakarma": minor
---

✨ Work with several GitHub accounts

- [✨ Added](#-added)

#### ✨ Added

- ✨ `vk gh:account:list` shows the signed-in GitHub CLI accounts, also with `--json`, and never a token
- ✨ Commands that read GitHub (`info`, `gh:project:inspect`, `gh:issue:list`, `gh:issue:view`, `gh:org:audit`, `gh:pr:list`, `gh:pr:checks`, `gh:pr:dependabot list`, `gh:run:watch`, `gh:run:logs`, `gh:release:status`) take `--account <login>` without changing the active account of `gh`
