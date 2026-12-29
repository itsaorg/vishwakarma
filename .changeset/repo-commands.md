---
"@itsaorg/vishwakarma": minor
---

🌿 Repo tasks, hooks, Git Flow with worktrees, and GitHub commands

- [What is new](#what-is-new)
- [How a claim is settled](#how-a-claim-is-settled)

#### What is new

- `vk setup`, `check`, `build`, `test` and `dev` run the tasks in `devenv.json`, for any language.
- `vk hook install` guards `main` and `develop` against direct commits and pushes, through Husky or plain Git hooks.
- `vk gf:feature|bugfix|hotfix|release:start|publish|finish` work from any worktree. `--worktree` starts a branch in its own folder outside the repo.
- `vk gh:issue:claim` and `gh:issue:move` drive the board, on GitHub or in `.agents/tasks.json`.
- `vk gh:codeowners`, `gh:project:init`, `gh:project:inspect`, `gh:label:sync`, `gh:org:audit` and `gh:org:ruleset` keep GitHub in step with the repo.

#### How a claim is settled

```mermaid
flowchart LR
    R["Card is Ready"] --> C["Add a claim comment"]
    C --> E{"Is it the earliest?"}
    E -- yes --> P["In Progress"]
    E -- no --> B["Remove it, exit code 2"]
```
