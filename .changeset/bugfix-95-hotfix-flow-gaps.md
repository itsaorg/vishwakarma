---
"@itsaorg/vishwakarma": minor
---

✨ Finish a hotfix or a release in one go

- [✨ Added](#-added)
- [🔧 Changed](#-changed)
- [🐛 Fixed](#-fixed)

#### ✨ Added

- ✨ A hotfix also goes into every open release branch, or `vk` says which one still needs it
- ✨ When `develop` takes only pull requests, `finish` and `gh:pr:review:merge` open the one for the way back, wait for its checks and merge it
- ✨ The plan of both commands names the tag, the workflow that it starts, and the way back into `develop`

#### 🔧 Changed

- 🔧 `gh:issue:create` suggests `gf:bugfix:start` for a bug
- 🔧 A release or hotfix without an issue gives a warning
- 🔧 The commands of the `pre-push` hook do not run for a deleted branch, or for a tag on a commit that is on `main` already

#### 🐛 Fixed

- 🐛 `changeset:version` changes only the versions and dependency ranges of your own packages in `package-lock.json`
