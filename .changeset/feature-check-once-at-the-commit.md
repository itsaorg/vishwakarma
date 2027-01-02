---
"@itsaorg/vishwakarma": minor
---

⚡ **A push does not repeat what the commit already proved**

**In this change**

- [🪝 Hooks](#-hooks)
- [🧪 Checks of this repo](#-checks-of-this-repo)

### 🪝 Hooks

- A command that stands in both `pre-commit` and `pre-push` runs once. The push skips it when it passed for exactly the same files at the commit, and says so.
- It runs again after `git commit --no-verify`, a rebase or a merge, and when a new or changed file lay beside the commit.
- `vk hook run pre-push --json` lists the skipped commands under `skipped`.

### 🧪 Checks of this repo

- The commit is the full gate: every test runs once, with coverage, on the computer of the contributor.
- A pull request into `develop` gets a quick check on GitHub. Releases, hotfixes, forks and Dependabot get the full one on Linux and Windows.
