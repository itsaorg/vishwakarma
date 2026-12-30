---
"@itsaorg/vishwakarma": minor
---

✨ List and read board cards

- [✨ Added](#-added)
- [📌 Good to know](#-good-to-know)

#### ✨ Added

- ✨ `vk gh:issue:list` lists the open cards of every repo on the board, the most urgent first. Filter them with `--status`, `--role`, `--agent` and `--repo`
- ✨ `vk gh:issue:view` shows one card with its text and the agent that claimed it
- ✨ `--if-changed` asks again without using up the GitHub rate limit when nothing changed

#### 📌 Good to know

- 📌 Both commands also read `.agents/tasks.json` in a repo without GitHub
