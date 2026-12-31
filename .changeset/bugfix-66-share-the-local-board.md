---
"@itsaorg/vishwakarma": patch
---

🩹 Share one local board between the worktrees of a repo

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 🐛 Every worktree reads and changes the `.agents/tasks.json` of the main checkout, so two agents can no longer claim the same card
