---
"@itsaorg/vishwakarma": patch
---

🩹 Say why an update failed on Windows

- [🔧 Changed](#-changed)
- [🐛 Fixed](#-fixed)

#### 🔧 Changed

- 🔧 A download that stopped is tried once more before it counts as a failure

#### 🐛 Fixed

- 🐛 A failed winget run now says what went wrong and what to do, instead of only the command and a number
- 🐛 When the installer of Git stops, vk names the programs that use Git
