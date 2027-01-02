---
"@itsaorg/vishwakarma": minor
---

🚀 Deploy and roll back on Cloudflare

- [✨ Added](#-added)
- [🔒 Security](#-security)
- [🐛 Fixed](#-fixed)

#### ✨ Added

- ✨ vk deploy:preview puts a branch on a test address
- ✨ vk deploy:run deploys an environment, and --dry-run shows the exact command
- ✨ vk deploy:rollback goes back to an earlier version, and says first that data is not undone
- ✨ vk deploy:secret lists the names of secrets, and sets one without ever seeing its value

#### 🔒 Security

- 🔒 Production asks a person in a terminal each time. --yes does not replace that, and an agent is refused

#### 🐛 Fixed

- 🐛 The deploy commands work on Windows in a folder with spaces in its name
