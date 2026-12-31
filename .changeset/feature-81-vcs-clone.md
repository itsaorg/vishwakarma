---
"@itsaorg/vishwakarma": minor
---

📥 Clone a repo with vk

- [✨ Added](#-added)

#### ✨ Added

- ✨ `vk vcs clone acme/app` clones a repo, starts on `develop`, and sets up the commit template and the hooks
- ✨ In a terminal it offers to run the setup of the repo. It never does that without a yes
- 🔒 A folder with files is never touched, a failed clone leaves nothing behind, and an address with a password is refused
