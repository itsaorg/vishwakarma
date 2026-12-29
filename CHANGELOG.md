# @itsaorg/vishwakarma

## 0.1.0

### Minor Changes

- 6932825: ✨ CLI core, local hand-off, config loader and modes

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

- ab16d26: 🩺 Provisioner, PATH handling, hardware profile and vk doctor

  - [What is new](#what-is-new)
  - [How a tool is provisioned](#how-a-tool-is-provisioned)

  #### What is new
  - `vk doctor` checks the machine and the repo, and gives a fix for each problem. With `--json` it also returns the hardware profile.
  - The provisioner picks the native package manager first, and a download with a checked SHA-256 second.
  - A vendor install script runs only from the vendor's own domains, after it is shown.
  - PATH changes touch the user PATH and one shell profile line, never the system PATH.

  #### How a tool is provisioned

  ```mermaid
  flowchart LR
      T["Tool"] --> M{"Does a package manager have it?"}
      M -- yes --> I["Install it"]
      M -- no --> D["Download, check SHA-256"]
      D --> B["~/.devenv/bin"]
  ```

- 29fac38: 🛠️ First release of vk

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

- 8d26008: 🧰 Installer registry with 31 tools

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

- ba8cfbb: 🖥️ Set up a machine with vk machine install, update and ssh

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

- 64211b3: 🌿 Repo tasks, hooks, Git Flow with worktrees, and GitHub commands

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

### Patch Changes

- c5902f5: 🔗 Finish keeps the folder you stand in, also behind a link

  - [What is fixed](#what-is-fixed)

  #### What is fixed

  `vk gf:<type>:finish` compared paths as text, so it could remove a worktree that you had entered through a link. It now compares the real folders.

  ```mermaid
  flowchart LR
      F["finish"] --> Q{"Do you stand in the worktree?"}
      Q -- yes --> K["Keep the folder"]
      Q -- no --> R["Remove it"]
  ```

- f0b1ab3: 🐍 Update no longer needs uv for a Python it did not install

  - [What is fixed](#what-is-fixed)

  #### What is fixed

  On a machine that has Python but no uv, `vk machine update` planned a uv command that would fail. It now gives the download page instead.

  ```mermaid
  flowchart LR
      U["machine update"] --> Q{"Is uv there?"}
      Q -- yes --> R["Update through uv"]
      Q -- no --> P["Give the download page"]
  ```
