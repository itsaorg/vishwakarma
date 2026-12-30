---
"@itsaorg/vishwakarma": patch
---

🩹 A whole release without help

- [What is fixed](#what-is-fixed)
- [How the guard decides now](#how-the-guard-decides-now)

#### What is fixed

- `vk gh:issue:move` puts an issue on the board when it is not there yet.
- `vk changeset:version` also updates `package-lock.json`.
- `vk gf:release:finish` no longer breaks tests that a pre-push hook runs, and says that a hook or origin stopped the push.

#### How the guard decides now

```mermaid
flowchart LR
    P["Push to develop"] --> Q{"Is it the commit that vk just made?"}
    Q -- yes --> A["Allowed"]
    Q -- no --> B["Blocked: open a pull request"]
```
