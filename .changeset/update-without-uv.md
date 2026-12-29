---
"@itsaorg/vishwakarma": patch
---

🐍 Update no longer needs uv for a Python it did not install

- [What is fixed](#what-is-fixed)

#### What is fixed

On a machine that has Python but no uv, `vk machine update` planned a uv command that would fail. It now gives the download page instead.

```mermaid
flowchart LR
    U["machine update"] --> Q{"Is uv there?"}
    Q -- yes --> R["Update through uv"]
    Q -- no --> P["Give the download page"]
```
