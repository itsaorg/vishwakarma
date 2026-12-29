---
"@itsaorg/vishwakarma": minor
---

🛠️ First release of vk

- [What is in it](#what-is-in-it)
- [How it fits together](#how-it-fits-together)
- [What to know](#what-to-know)

#### What is in it

- Machine setup, repo tasks and hooks, Git Flow with worktrees, and GitHub boards, labels and rulesets, in one command.
- The same commands for people and agents: prompts in a terminal, `--yes --json --dry-run` everywhere else.
- A README for npm and a usage guide with examples for every command.

#### How it fits together

```mermaid
flowchart LR
    G["Global vk"] --> L["The copy the repo pins"]
    L --> C["devenv.json"]
    C --> M["Machine"]
    C --> T["Tasks and hooks"]
    C --> F["Git Flow"]
    C --> H["GitHub"]
```

#### What to know

- It needs Node.js 26.
- I tested it on Windows 11 and Debian Linux. It has not run on a Mac yet.
