---
"@itsaorg/vishwakarma": minor
---

🌿 Named tasks, git commands and a full Git Flow

- [What is new](#what-is-new)
- [How it fits together](#how-it-fits-together)
- [What to know](#what-to-know)

#### What is new

- `vk run <task>` runs a task of any name from `devenv.json`, and `vk clean` deletes build output.
- `vk git:commit`, `git:pull`, `git:switch`, `git:sync:base`, `git:upstream:set`, `git:tag:version`, `git:tag:verify` and `git:setup`.
- `vk gf:support:start | publish | finish` and `vk gf:release:backmerge`.
- `gf:*:finish --merge` merges a green and approved pull request with a merge commit.

#### How it fits together

```mermaid
flowchart LR
    I["Open issue"] --> S["start"]
    S --> P["publish: changeset and linked issue"]
    P --> F["finish --merge"]
    F --> C["Issue closed, branch removed"]
```

#### What to know

- `start` now stops when the issue in the branch name is closed or missing. Pass `--no-issue` to go on.
- `publish` now stops when a repo with Changesets gets a change without one. Pass `--allow-no-changeset` to go on.
- `publish` takes the title from the text or the issue before it takes it from the first commit.
