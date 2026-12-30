---
"@itsaorg/vishwakarma": patch
---

🃏 Read every rule in dependabot.yml

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 🃏 `vk npm:deps:outdated` and `vk gf:release:start` understand wildcards in `.github/dependabot.yml`, such as `expo-*` and `@react-native/*`
- 🎚️ Major, minor and patch rules each cover only their own kind of update. Before, a skipped major also hid a minor that was behind
- 🚫 A rule without `update-types` skips every update of that package, as Dependabot does
