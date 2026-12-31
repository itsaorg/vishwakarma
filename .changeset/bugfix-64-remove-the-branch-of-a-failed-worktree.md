---
"@itsaorg/vishwakarma": patch
---

🩹 Leave no branch behind when a worktree cannot be made

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 🐛 `vk gf:<type>:start --worktree` removes the new branch when its folder cannot be made, so the same command works on the second try
