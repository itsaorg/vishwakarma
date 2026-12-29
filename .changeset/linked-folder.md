---
"@itsaorg/vishwakarma": patch
---

🔗 Finish keeps the folder you stand in, also behind a link

- [What is fixed](#what-is-fixed)

#### What is fixed

`vk gf:<type>:finish` compared paths as text, so it could remove a worktree that you had entered through a link. It now compares the real folders.

```mermaid
flowchart LR
    F["finish"] --> Q{"Do you stand in the worktree?"}
    Q -- yes --> K["Keep the folder"]
    Q -- no --> R["Remove it"]
```
