---
"@itsaorg/vishwakarma": patch
---

🩹 Clear a lock that a killed process left on the local board

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 🐛 A `.agents/tasks.json.lock` whose process is gone, or that is over a minute old, no longer blocks `claim` and `move`
- 🐛 A lock that is in use still ends with exit code `2`
