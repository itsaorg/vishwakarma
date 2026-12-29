---
"@itsaorg/vishwakarma": minor
---

🖥️ Set up a machine with vk machine install, update and ssh

- [What is new](#what-is-new)
- [What vk machine ssh does](#what-vk-machine-ssh-does)

#### What is new

- `vk machine install` installs the base set and the tools in `devenv.json`, or only the ones named. `--profile full` takes them all.
- `vk machine update` updates tools that are already there.
- `vk machine ssh` creates an ed25519 key, loads it into ssh-agent, signs commits with it and adds it to GitHub. An existing key is never overwritten.
- All three show the plan with `--dry-run`, and need `--yes` when nobody can answer.

#### What vk machine ssh does

```mermaid
flowchart LR
    K["Key"] --> A["ssh-agent"]
    K --> G["Git name, email and signing"]
    K --> H["GitHub: sign in and signing"]
```
