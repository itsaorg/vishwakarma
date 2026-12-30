---
"@itsaorg/vishwakarma": minor
---

🐙 GitHub commands for pull requests, runs and issues

- [What is new](#what-is-new)
- [How a review becomes a merge](#how-a-review-becomes-a-merge)
- [What to know](#what-to-know)

#### What is new

- `vk gh:pr:checks`, `gh:pr:edit`, `gh:pr:assign`, `gh:pr:review:merge` and `gh:pr:dependabot list | merge | close`.
- `vk gh:run:watch`, `gh:run:logs`, `gh:run:rerun` and `gh:release:status`.
- `vk gh:issue:create`, `gh:comment:create` and `gh:milestone:ensure`.
- `vk gh:repo:create` and `gh:repo:visibility`.

#### How a review becomes a merge

```mermaid
flowchart LR
    C["Checks are green"] --> R["Review"]
    R --> M["Merge commit"]
    M --> F["Issue closed, branch removed"]
```

#### What to know

- Every command that changes something on GitHub asks first, or needs `--yes`. `--dry-run` shows the plan.
- GitHub does not let people approve their own pull request, so `gh:pr:review:merge` leaves a comment there.
