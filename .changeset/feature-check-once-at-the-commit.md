---
"@itsaorg/vishwakarma": minor
---

⚡ Check once, at the commit

- [✨ Added](#-added)
- [🔧 Changed](#-changed)

#### ✨ Added

- ✨ A push skips a command that passed for exactly the same files at the commit, and says so
- ✨ This counts for every worktree of the repo, so a release goes back into develop without a second run
- ✨ vk hook run pre-push --json lists the skipped commands under skipped

#### 🔧 Changed

- 🔁 The commands run again after git commit --no-verify, a rebase or a merge with other files
- 🔧 The commands run again when a new or changed file lay beside the commit
- ⚡ The tests of this repo run about twice as fast, and GitHub runs the full check only for releases, hotfixes, forks and Dependabot
