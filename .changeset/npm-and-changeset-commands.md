---
"@itsaorg/vishwakarma": minor
---

📦 npm and changeset commands

- [What is new](#what-is-new)
- [From a name to a release](#from-a-name-to-a-release)
- [What to know](#what-to-know)

#### What is new

- `vk npm:deps:add | remove | update | outdated`.
- `vk changeset:add | status | version`.
- `vk npm:pack:smoke`, `npm:list-published-versions` and `npm:resolve-publish-dist-tag`.
- `vk npm:publish:local` reserves a name, `npm:trust` connects a workflow, and `npm:release` and `npm:publish:worker` publish.
- `vk doctor` checks the npm sign-in of a repo with a public package.

#### From a name to a release

```mermaid
flowchart LR
    L["npm:publish:local"] --> T["npm:trust"]
    T --> R["npm:release in a workflow"]
```

#### What to know

- `gf:release:start` now stops when dependencies are behind. Pass `--allow-outdated` to go on.
- Nothing is published without `--yes` or your answer.
