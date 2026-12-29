---
"@itsaorg/vishwakarma": minor
---

🧰 Installer registry with 31 tools

- [What is new](#what-is-new)
- [How a tool is installed](#how-a-tool-is-installed)

#### What is new

- One file per tool in `src/installers`, each with detect, install, update and verify.
- A tool that is already installed is found and skipped, however it was installed.
- The base set is Git, Git Flow, the GitHub CLI, Node.js, uv and Python. Everything else installs only when it is asked for.
- A tool that would leave less than 5 GB of free disk space is refused.
- `grok` counts only when it is xAI's own, not a community package of the same name.

#### How a tool is installed

```mermaid
flowchart LR
    A["Tool"] --> B{"Installed?"}
    B -- yes --> S["Skip"]
    B -- no --> P["Package manager"]
    P -- "not there" --> R["Checked download"]
    R -- "not there" --> V["Vendor script or uv"]
    V -- "not there" --> W["Link to the download page"]
```
