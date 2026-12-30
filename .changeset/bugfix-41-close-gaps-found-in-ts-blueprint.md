---
"@itsaorg/vishwakarma": minor
---

🧩 Gaps found while moving a repo to vk

- [✨ Added](#-added)
- [🐛 Fixed](#-fixed)

#### ✨ Added

- 🏷️ `vk npm:deprecate:reservation` marks the placeholder versions `0.0.0` and `0.0.0-stage` on npm as deprecated. It refuses a version that is still `latest`.
- 💬 `hooks` takes `commit-msg`. Each command gets the file with the commit message as its last argument, and `vk hook install` writes that hook when it has commands.

#### 🐛 Fixed

- 🐶 `vk git:setup` no longer fails outside a git repo, so it can run in the `prepare` script of a Docker build.
