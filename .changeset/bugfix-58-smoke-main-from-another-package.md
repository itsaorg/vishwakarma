---
"@itsaorg/vishwakarma": patch
---

📦 Accept a main from another package

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 📦 `vk npm:pack:smoke` accepts a `main` that names a file of a dependency, such as `expo-router/entry` in Expo apps. A missing file of the package itself still fails
