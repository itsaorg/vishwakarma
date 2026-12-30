---
"@itsaorg/vishwakarma": patch
---

🩹 A whole release without help

- [🐛 Fixed](#-fixed)
- [🔒 Stricter guard](#-stricter-guard)
- [🔁 How it works](#-how-it-works)

#### 🐛 Fixed

- 📋 `vk gh:issue:move` puts an issue on the board when it is not there yet.
- 🔢 `vk changeset:version` also updates `package-lock.json`.
- 🧪 `vk gf:release:finish` no longer breaks the tests that a pre-push hook runs.
- 💬 When its push fails, the message names both a hook and origin as the possible reason.

#### 🔒 Stricter guard

- 🛡️ Only the exact commit that `vk` made may go to `main` or `develop`. Before, anything a hook started could push there.

#### 🔁 How it works

```mermaid
flowchart LR
    P["Push to develop"] --> Q{"Is it the commit that vk just made?"}
    Q -- yes --> A["✅ Allowed"]
    Q -- no --> B["🚫 Blocked: open a pull request"]
```
