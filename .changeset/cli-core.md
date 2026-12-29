---
"@itsaorg/vishwakarma": minor
---

✨ CLI core, local hand-off, config loader and modes

- [What is new](#what-is-new)
- [How a command runs](#how-a-command-runs)

#### What is new

- `vishwakarma` and `vk` run `info`, `config init | validate | schema` and `alias install | remove`.
- Every command takes `--yes`, `--json`, `--dry-run` and `--verbose`.
- `.devenv/devenv.json` is checked against a published JSON Schema, with the `devenv` key in `package.json` as the fallback.
- A repo is detected as local-only, personal or organization.

#### How a command runs

```mermaid
flowchart LR
    G["Global vk"] --> Q{"Does the repo pin a copy?"}
    Q -- yes --> L["Run the pinned copy"]
    Q -- no --> S["Run this copy"]
```
