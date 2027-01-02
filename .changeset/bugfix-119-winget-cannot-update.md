---
"@itsaorg/vishwakarma": patch
---

🩹 Say when winget cannot update an app

- [✨ Added](#-added)
- [🐛 Fixed](#-fixed)

#### ✨ Added

- ✨ -v shows the version, and -V still works

#### 🐛 Fixed

- 🐛 vk machine update no longer calls an app up to date when winget knows a newer version that it cannot install
- 🐛 npm asks the registry again, so a version that was just published is found
