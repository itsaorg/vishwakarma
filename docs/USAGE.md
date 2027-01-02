# 📖 Using vk

- [🧭 Three ways to run it](#-three-ways-to-run-it)
- [🩺 Check a machine](#-check-a-machine)
- [🖥️ Set up a machine](#️-set-up-a-machine)
- [🔑 SSH key and signed commits](#-ssh-key-and-signed-commits)
- [⚙️ vk.json](#️-vkjson)
- [▶️ Tasks](#️-tasks)
- [🪝 Hooks and guards](#-hooks-and-guards)
- [📥 Get a repo](#-get-a-repo)
- [👉 Command guide](#-command-guide)
- [🔧 Git commands](#-git-commands)
- [🌿 Git Flow](#-git-flow)
- [🔀 Pull requests, runs and issues](#-pull-requests-runs-and-issues)
- [📦 npm and changesets](#-npm-and-changesets)
- [📋 The board](#-the-board)
- [🐙 GitHub settings as code](#-github-settings-as-code)
- [🚀 Deployments](#-deployments)
- [🔁 Global and pinned copies](#-global-and-pinned-copies)

## 🧭 Three ways to run it

Run `vk` on its own in a terminal to pick a command from a list. Every command also works without questions.

```mermaid
flowchart LR
    A["vk command"] --> B{"--dry-run?"}
    B -- yes --> C["Show the plan"]
    B -- no --> D{"--yes?"}
    D -- yes --> E["Do it"]
    D -- no --> F{"Is a person there?"}
    F -- yes --> G["Ask, then do it"]
    F -- no --> H["Stop with exit code 1"]
```

| Way       | Example                                    | Result                                 |
| --------- | ------------------------------------------ | -------------------------------------- |
| A person  | `vk machine install uv`                    | Asks once, then installs               |
| An agent  | `vk machine install uv --yes --json`       | Asks nothing, prints one JSON object   |
| Only look | `vk machine install uv --dry-run --json`   | Prints the plan and changes nothing    |

The JSON always has `ok` and `warnings`. When a command fails it has `error.message` and `error.exitCode`:

```json
{ "ok": false, "error": { "message": "feature/login already exists.", "exitCode": 2 } }
```

Exit codes are `0` for success, `1` for an error, and `2` when a policy or somebody else's work is in the way.

### See what it does

In a terminal, each command starts with a box, shows the programs it runs, and ends with a box that has the result and the time. All of it goes to stderr, so a pipe gets only the result.

| Option      | What it shows                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------- |
| None        | The boxes, the steps and the result                                                               |
| `--verbose` | Also every quick question to Git, GitHub and the system, with its time, exit code and output      |
| `--quiet`   | Only the result. A program that `vk` starts, such as `git push`, still shows its own output       |
| `--json`    | One JSON object on stdout, without boxes. It can be used together with `--verbose`                |

In CI and without a terminal there are no boxes. `vk` hides tokens and passwords in what it shows, and never shows the output of a sign-in check.

### Every command

```bash
vk commands
vk commands --json
```

`vk commands --json` is for other programs, such as the page of `brk ui`. It has the arguments and options of each command, and its `kind`: `look` only reads, `change` changes something, and `terminal` needs a person in a terminal.

## 🩺 Check a machine

```bash
vk doctor
vk doctor --json
vk machine profile
vk machine profile --json
vk machine load
vk machine load --json
vk info --json
```

`vk doctor` checks runtimes, tools, PATH, Git, GitHub sign-in and disk space. It exits with `1` when a check fails. Warnings do not change the exit code. The JSON also has the hardware profile, with the video memory tier for local models.

`vk machine profile` prints only that profile, under the same `hardware` key. It runs no checks, so a missing tool or sign-in does not change its exit code.

`vk machine load` shows the current load of the processor, memory and each graphics card, under the `load` key with `--json`:

- CPU load comes from two `os.cpus()` snapshots 250 ms apart. Memory comes from `os.totalmem()` and `os.freemem()`.
- On Windows it reads `Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine`, `Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory` and current adapter names from `HKLM:\SOFTWARE\Microsoft\DirectX` (matching each key's `LastSeen` to the parent key's `LastSeen` and joining `AdapterLuid` to `luid_0xHIGH_0xLOW` as `HIGH * 2^32 + LOW`) in one PowerShell call without administrator rights. It leaves out `Microsoft Basic Render Driver`, merges `nvidia-smi` memory and temperature into the counter entry with the same unique name, keeps duplicate-named entries separate with a reason, uses `DedicatedUsage` for non-NVIDIA cards with dedicated memory, and leaves memory `null` for cards that share system memory. Any LUID without a matching DirectX name is still listed as `GPU (luid_…)`.
- On Linux it uses `nvidia-smi` and AMD's `gpu_busy_percent` under `/sys/class/drm/card*/device/` (with optional VRAM and `hwmon` temperature files).
- On macOS it reads `ioreg -r -d 1 -w 0 -c IOAccelerator`.
- Any value that cannot be read stays `null` in JSON and empty in text, with the reason next to it. It is never guessed.

Where GPU load has been tested:

| System | Status |
| --- | --- |
| Windows 11 (dual-GPU laptop, Intel Iris Xe + NVIDIA GeForce RTX 2050) | Tested live without administrator rights: returns exactly two named cards (`Intel(R) Iris(R) Xe Graphics` from Windows counters with shared-memory reason, and `NVIDIA GeForce RTX 2050` merged with `nvidia-smi` memory and temperature); `Microsoft Basic Render Driver` is omitted. |
| Windows single-GPU and Windows AMD/Intel-only (including dedicated `DedicatedUsage`) | Unit tests only. |
| Linux `nvidia-smi` and AMD `gpu_busy_percent` | Unit tests only. |
| macOS `ioreg` | Unit tests only. |

```mermaid
flowchart LR
    D["vk doctor"] --> H["Hardware"]
    D --> C["Checks"]
    C --> F["A fix for each problem"]
```

## 🖥️ Set up a machine

```bash
vk machine install
vk machine install --dry-run
vk machine install rust docker-desktop --yes --json
vk machine install --profile full --dry-run
vk machine update
vk machine update gh --yes --json
vk machine uninstall vlc --dry-run
```

Without tool names, `install` takes the base set and the `tools` in `vk.json`. The base set is `node`, `git`, `git-flow`, `gh`, `uv`, `python` and `barbarik`.

`barbarik` is [`brk`](https://github.com/itsaorg/barbarik), which runs the coding agents. npm installs it for the whole machine. In CI it is left out, unless you name it or `vk.json` lists it. Run `brk setup` afterwards.

```mermaid
flowchart LR
    T["Tool"] --> I{"Installed?"}
    I -- yes --> S["Skip"]
    I -- no --> P["Package manager"]
    P -- "not there" --> R["Checked download"]
    R -- "not there" --> V["Vendor script or uv"]
    V -- "not there" --> W["Link to the download page"]
```

| Group      | Tool ids                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| VCS        | `git`, `git-flow`, `gh`, `github-desktop`                                                              |
| Runtimes   | `node`, `uv`, `python`, `rust`, `c-cpp`                                                                |
| Containers | `docker`, `docker-compose`, `docker-desktop`                                                           |
| Cloud      | `wrangler`, `doctl`                                                                                    |
| AI agents  | `barbarik`, `claude-cli`, `agy-cli`, `grok-build`, `claude-desktop`, `agy-desktop`, `grok-bot`, `grok-desktop` |
| Dev apps   | `vscode`, `postman`, `mongodb-compass`                                                       |
| Browsers   | `brave` |
| Creative   | `blender`, `davinci-resolve`                                                                           |
| Data       | `kaggle`                                                                                               |
| Local AI   | `local-llm`, `local-image-gen`, `local-video-gen`, `local-media-edit`, `local-audio-gen`               |

An install that would leave less than 5 GB of free disk space is refused. A tool with the status `manual` has no installer for this system, so the result gives its download page.

### See every tool and app, and their updates

```bash
vk machine list
vk machine list --kind app
vk machine list --installed
vk machine list --updates --json
vk machine list git vlc
vk machine install vlc spotify --dry-run
```

`vk machine list` shows what `vk` can install, which of it is there, its version and whether there is a newer one. It asks each package manager once, so it takes seconds, and it changes nothing. `vk machine update` installs the updates that you name.

When `winget` fails, `vk` says why in plain words. A download that stopped is tried once more. Git cannot be updated while a program uses it, so `vk` names the ones that do, such as Git Bash, an editor or a coding agent. When another installer put an app there, winget can know a newer version and still not install it. `vk` then points at the app itself.

### Remove a tool or an app

```bash
vk machine uninstall vlc --dry-run
vk machine uninstall vlc spotify
vk machine uninstall vlc --yes --json
```

`vk` shows the exact commands first and asks. `--dry-run` only shows them. In `vk machine list --json`, `canUninstall` says what it can remove.

- It only removes what a package manager reports as installed: `winget`, `choco`, `scoop`, `brew`, `apt`, `dnf`, `pacman`, npm or uv. For anything else, such as an app of the Microsoft Store, it says how to remove it by hand.
- It never removes Node.js, Git, `vk` or `brk`, because `vk` and `brk` do not work without them.
- It removes one package at a time, and never the ones that need it. On Linux the command then fails and names them.
- Files and settings of an app can stay behind, for example in your home folder.

### Apps by name

An app has a window, and everything else is a tool. These popular apps are in no profile, so only their id installs them:

| Group         | App ids |
| ------------- | ------- |
| Browsers | `google-chrome`, `firefox`, `microsoft-edge`, `zen-browser`, `tor-browser`, `vivaldi`, `opera` |
| Communication | `discord`, `slack`, `whatsapp`, `zoom`, `telegram`, `microsoft-teams`, `signal`, `thunderbird` |
| Office | `libreoffice`, `obsidian`, `notion`, `1password`, `bitwarden`, `google-drive`, `adobe-reader`, `dropbox`, `onedrive`, `todoist` |
| Media | `spotify`, `vlc`, `obs-studio`, `calibre`, `audacity`, `handbrake` |
| Creative | `figma`, `drawio`, `godot`, `inkscape`, `gimp`, `unity-hub`, `krita` |
| Games | `steam`, `epic-games` |
| Utilities | `7zip`, `powertoys`, `winrar`, `everything`, `sharex`, `rufus`, `balena-etcher`, `tailscale`, `localsend`, `qbittorrent`, `anydesk`, `teamviewer`, `raycast`, `rectangle` |
| Dev apps | `zed`, `android-studio`, `intellij-idea`, `pycharm`, `jetbrains-toolbox`, `sublime-text`, `notepad-plus-plus`, `windows-terminal`, `warp`, `dbeaver`, `bruno`, `insomnia`, `wireshark`, `winscp`, `putty` |
| AI | `grok-build-desktop`, `chatgpt`, `lm-studio` |

- `claude-desktop` and `agy-desktop` are optional in the same way. Agents and `brk` work with `claude-cli` and `agy-cli`.
- `grok-build-desktop` is the app that was named Cursor. `grok-build` is the tool for the terminal.
- `vishwakarma` is `vk` itself. `vk machine update vishwakarma` updates the copy for the whole machine.
- An app from the Microsoft Store is shown, and the Store updates it.
- `raycast` and `rectangle` are only for macOS. An app that no package manager has here gives its download page.

### Sign in to the tools

```bash
vk machine signin
vk machine signin claude-cli
vk machine signin --check --json
```

This shows whether `gh`, `wrangler`, `doctl`, `claude-cli`, `agy-cli` and `grok-build` are signed in. In a terminal it then opens the sign-in of each installed tool that is not, and checks again. The tool itself does the sign-in, so `vk` never sees a password or a token, and it does not print the account.

With `--check`, `--dry-run` or `--json`, and without a terminal, it opens nothing. The exit code is `2` while a tool is not signed in. Grok Build has no command that tells, so its status is `unknown`. `wrangler` signs in with `wrangler login`, and `doctl` signs in with `doctl auth login`.

`wrangler` and `doctl` are in no profile, so only their id installs them. `wrangler` installs globally with npm on Windows, Linux and macOS. `doctl` installs with winget, Chocolatey, Scoop, Homebrew, dnf or pacman, and shows its download page when `apt` is the only package manager.

## 🔑 SSH key and signed commits

```bash
vk machine ssh
vk machine ssh --dry-run
vk machine ssh --name "Ada Lovelace" --email ada@example.com --yes --json
```

This creates `~/.ssh/id_ed25519`, loads it into ssh-agent, sets git's name, email and SSH signing, and adds the public key to GitHub. An existing key or signing setup is kept.

```mermaid
flowchart LR
    K["Key"] --> A["ssh-agent"]
    K --> G["Git name, email and signing"]
    K --> H["GitHub: sign in and signing"]
```

In a terminal, `ssh-keygen` asks you for a passphrase. With `--yes` the key gets none, and a warning says how to add one. A step only you can do is marked 👉 with the command to run, and `complete` is `false` in the JSON.

## ⚙️ vk.json

```bash
vk config init
vk config init --dry-run
vk config validate --json
vk config schema
vk config migrate --dry-run
vk config migrate --yes
```

The config is `.vishwakarma/vk.json`. A `"vishwakarma"` key in `package.json` is the fallback.

```json
{
  "$schema": "https://raw.githubusercontent.com/itsaorg/vishwakarma/main/schema/vk.schema.json",
  "name": "shop",
  "runtimes": { "node": "26", "python": "3.13" },
  "tools": ["docker-desktop"],
  "tasks": {
    "setup": ["npm run setup"],
    "check": ["npm run check", "uv run pytest"]
  },
  "hooks": { "pre-commit": ["npm run lint"] },
  "gitFlow": { "worktrees": "~/worktrees" },
  "github": { "codeowners": { "*": ["@acme/core"] } }
}
```

```mermaid
flowchart LR
    D[".vishwakarma/vk.json"] --> C["Config"]
    P["package.json, vishwakarma key"] -. "only when there is no vk.json" .-> C
    C --> V["Checked against the schema"]
```

vk 0.2 kept its config in `.devenv/devenv.json`, or in a `"devenv"` key in `package.json`. This version still reads both and warns. `vk config migrate` moves the config to `.vishwakarma/vk.json`, points it at the new schema and removes the old file or key. It stops when the old and new configs differ.

Verified downloads now go to `~/.vishwakarma/bin`. Tools in `~/.devenv/bin` keep working, and `vk machine update` moves them.

## ▶️ Tasks

```bash
vk setup
vk check --json
vk build --dry-run
vk test
vk dev
vk run
vk run db:seed --dry-run
vk run db:seed -- --file demo.sql
vk clean dist coverage
vk clean dist --dry-run --json
```

Each task runs its commands from `vk.json` in order, in the root of the repo, and stops at the first one that fails. A task can have any name. `setup`, `check`, `build`, `test` and `dev` have a command of their own, and `vk run <task>` runs all of them. On its own, `vk run` lists the tasks. Arguments after `--` go to the last command of the task.

`vk clean` deletes build output. It refuses a path outside the repo, a path with files that Git tracks, and a path that is not in `.gitignore`.

```mermaid
flowchart LR
    T["vk check"] --> A["First command"]
    A -- passed --> B["Next command"]
    A -- failed --> X["Exit code 1"]
```

## 🪝 Hooks and guards

```bash
vk hook install
vk hook install --dry-run
vk hook install --yes --json
vk hook run pre-commit
vk hook run commit-msg .git/COMMIT_EDITMSG
```

The hooks refuse a direct commit or push to `main` and `develop`, then run the commands under `hooks` in `vk.json`. In a Node repo with Husky they go into `.husky`, elsewhere into `.git/hooks`.

`commit-msg` is written when `hooks` has commands for it. Each of them gets the file with the message as its last argument, so `"commit-msg": ["npx commitlint --edit"]` checks the message.

A push does not repeat a command that passed for the same files at the commit. `vk` remembers this inside `.git`, only when the command is the same in `pre-commit` and `pre-push`, and only when no other new or changed file lay beside the commit. So `git commit --no-verify`, a rebase or a merge runs the commands at the push.

```mermaid
flowchart LR
    G["git commit or git push"] --> Q{"To main or develop?"}
    Q -- yes --> X["Refused, exit code 2"]
    Q -- no --> P{"Passed for these files at the commit?"}
    P -- no --> R["Commands of the repo"]
    P -- yes --> N["Nothing to repeat"]
```

## 📥 Get a repo

```bash
vk vcs clone acme/app
vk vcs clone acme/app my-folder --branch main
vk vcs clone https://gitlab.com/acme/app.git --dry-run
npx @itsaorg/vishwakarma vcs clone acme/app
```

`vk vcs clone` replaces `git clone`. It starts on `develop` when the repo has one, uses the commit template of the repo, and adds the [hooks](#-hooks-and-guards) when the repo has a `vk.json`. The last line works without `vk` on the machine.

```mermaid
flowchart LR
    C["Clone"] --> D["Switch to develop"]
    D --> H["Commit template and hooks"]
    H --> Q{"Is a person there?"}
    Q -- yes --> S["Offer to run the setup"]
    Q -- no --> N["Name the next command"]
```

- The setup comes from the repo, so it runs only after a yes in a terminal. Read it first when you do not know the repo.
- A folder that holds files is never touched. When the clone fails, no folder stays behind.
- An address with a password or token in it is refused, because Git would keep it in the repo.

## 👉 Command guide

```bash
vk guide status
vk guide on
vk guide off
```

`vk guide on` shows the `vk` command when somebody types the `git` or `gh` one out of habit. It needs a `vk` that is installed for the whole machine.

```mermaid
flowchart LR
    T["git commit -m ..."] --> Q{"Is there a vk version?"}
    Q -- no --> R["Runs as typed"]
    Q -- yes --> P{"Who typed it?"}
    P -- "a person" --> A["Shows the vk command and offers to run it"]
    P -- "Claude Code" --> S["Stops it and names the vk command"]
```

| Typed                                                   | Guided to                                                |
| ------------------------------------------------------- | -------------------------------------------------------- |
| `git clone`, `gh repo clone`                            | `vk vcs clone`                                           |
| `git commit`, `git pull`                                | `vk git:commit`, `vk git:pull`                           |
| `git push`, `gh pr create` on a Git Flow branch         | `vk gf:<type>:publish`                                   |
| `git switch -c feature/...`, `git checkout -b`          | `vk gf:<type>:start`                                     |
| `gh pr merge`                                           | `vk gh:pr:review:merge`                                  |
| `gh issue create`, `gh pr comment`, `gh issue comment`  | `vk gh:issue:create`, `vk gh:comment:create`             |

- Everything else runs as typed: `git status`, `git log`, `git diff`, and options that `vk` does not have, such as `git commit --amend`. So does every command in a repo without a `vk.json`, except for a clone.
- `command git commit` skips the guide once, in Bash, Zsh and PowerShell.
- It works in Bash, Zsh, PowerShell and Claude Code. It adds one line to each shell profile, and a hook to `~/.claude/settings.json`. `vk guide off` takes them out and leaves the rest of each file as it was.
- VS Code, GitHub Desktop, npm, CI and scripts call Git themselves, so they never see the guide. It ends no program.
- When Windows does not let PowerShell load a profile, `vk` says which setting that needs, and changes nothing there.

## 🔧 Git commands

```bash
vk git:setup
vk git:commit --all --message "feat: add login"
vk git:commit --file message.txt --dry-run
vk git:pull
vk git:switch feature/login
vk git:sync:base
vk git:upstream:set develop
vk git:tag:version --dry-run
vk git:tag:version --push --yes
vk git:tag:verify v1.2.0
```

`git:pull` only moves a branch forward. `git:sync:base` merges `develop` into your branch, and leaves a conflict for you to solve. `git:tag:version` tags the version in `package.json` on `main`, and asks before it pushes, because a pushed tag usually starts a release. `git:tag:verify` reads `GITHUB_REF_NAME` when you pass no tag, so a release workflow can start with it.

```mermaid
flowchart LR
    C["git:commit"] --> S["git:sync:base"]
    S --> P["gf:feature:publish"]
    P --> M["Merged on GitHub"]
    M --> L["git:pull"]
```

## 🌿 Git Flow

```bash
vk gf:feature:start login
vk gf:feature:start login --worktree --json
vk gf:feature:start 12-add-login
vk gf:feature:start add-login --issue 12
vk gf:feature:publish --title "feat: add login" --body-file body.md
vk gf:feature:publish --draft --dry-run
vk gf:feature:finish --dry-run
vk gf:feature:publish --label "good first issue" --assignee octocat
vk gf:feature:finish login --yes --json
vk gf:feature:finish --merge --allow-unapproved --yes
vk gf:release:start 1.2.0
vk gf:release:publish
vk gf:release:finish --yes
vk gf:release:backmerge --dry-run
vk gf:release:backmerge --yes
vk gf:support:start 1.x v1.2.0
vk gf:support:publish --base main --allow-no-changeset
vk gf:support:finish --dry-run
```

`bugfix` works like `feature`, and `hotfix` works like `release` but starts from `main`. A worktree goes to `<folder of the repo>/../worktrees/<repo>/<branch>`, or under `gitFlow.worktrees`.

```mermaid
flowchart LR
    S["start"] --> P["publish: push and pull request"]
    P --> M["Review and merge on GitHub"]
    M --> F["finish"]
    F --> C["Remove the branch and worktree"]
    F -. "release and hotfix" .-> T["Tag, then merge back into develop"]
```

| Step      | What it checks on GitHub                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------ |
| `start`   | The issue is open. It comes from `--issue`, or from a name such as `12-add-login`. `--no-issue` skips this               |
| `publish` | A repo with Changesets has a new one, unless you pass `--allow-no-changeset`. The pull request closes the issue          |
| `finish`  | The pull request is merged. Then it closes the issue                                                                     |

A release or hotfix also needs a version above the last tag. Before it is published, its changesets must be used up and `package.json` must have its version.

`finish` merges a pull request only with `--merge`, always with a merge commit, and only when its checks passed and it has an approving review. `--allow-unapproved` is for people who work alone, and `--allow-no-checks` for repos without checks. When `develop` takes no direct push, `finish` brings `main` back with a pull request: it opens one, waits for its checks and merges it. `gf:release:backmerge` does only this step.

A hotfix also goes into every release branch that is open on GitHub. When the two changed the same lines, which is normal once the release has its new version, `finish` says so, and you merge the tag into the release yourself.

`--dry-run` shows all of it first, such as `push the tag v1.1.1, which starts release.yml`.

Without `--merge`, `finish` stops with exit code `2` until the pull request is merged. In a repo without GitHub it makes the merge commit itself.

## 🔀 Pull requests, runs and issues

```bash
vk gh:issue:create --title "Add login" --body-file issue.md --label bug --milestone v1.1.0
vk gh:issue:seed --dir issues --dry-run
vk gh:issue:seed --dir issues --yes --json
vk gh:milestone:ensure v1.1.0 --due 2027-01-31
vk gh:milestone:ensure v1.1.0 --copy-from other-repo --yes
vk gh:comment:create 12 --body-file comment.md
vk gh:pr:list --assignee @me
vk gh:pr:checks 34 --watch
vk gh:pr:edit 34 --title "feat: add login" --body-file pr.md
vk gh:pr:assign 34 ana bo
vk gh:pr:review:merge 34 --body-file review.md --dry-run
vk gh:pr:review:merge 34 --body-file review.md --yes
vk gh:pr:review:merge 34 --body-file review.md --no-merge
vk gh:pr:dependabot list
vk gh:pr:dependabot merge 35 --yes
vk gh:pr:dependabot close 36 --comment-file why.md
vk gh:run:watch ci.yml develop
vk gh:run:logs ci.yml develop
vk gh:run:logs 123456 --all
vk gh:run:rerun 123456 --yes
vk gh:release:status v1.2.0 --watch
```

`gh:issue:seed` creates one issue for each `.md` file in a folder, in the order of the file names. A file starts with JSON between two `---` lines, and the text follows. Only `title` is needed. `fields` are the single select fields of the board:

```markdown
---
{
  "title": "Add login",
  "labels": ["bug"],
  "assignees": ["astitvsingh"],
  "milestone": "v1.1.0",
  "fields": { "Status": "🚦 Ready", "Size": "S" }
}
---

People cannot sign in yet.
```

It checks every file, label, milestone and field before it creates the first issue. Run it again after a failure: an issue with the same title is used again, and only its empty board fields are filled in. The output says which issues it reused.

`gh:pr:list` shows the open pull requests of the repo, with their checks, review and conflicts. It takes `--assignee`, `--author` and `--reviewer`, and `@me` is the account that is signed in.

`gh:issue:create` also prints the command that starts the work: `gf:bugfix:start` for a bug, and `gf:feature:start` for the rest. `gh:pr:checks` and `gh:run:watch` exit with `1` when something failed, so a script can wait for them.

```mermaid
flowchart LR
    C["Checks are green"] --> R["Review"]
    R --> O{"Your own pull request?"}
    O -- no --> A["Approve"]
    O -- yes --> N["Comment"]
    A --> M["Merge commit"]
    N --> M
    M --> F["Close the issue, remove the branch"]
```

`gh:pr:review:merge` posts nothing while a check fails or still runs. `gh:pr:dependabot merge` takes only pull requests from Dependabot into `develop`. It asks for a rebase first when the branch is behind.

## 📦 npm and changesets

```bash
vk npm:deps:add zod
vk npm:deps:add vitest --dev
vk npm:deps:update
vk npm:deps:remove zod
vk npm:deps:outdated --strict
vk changeset:add
vk changeset:add --bump minor --summary "Add a login" --added "A form with a passkey" --fixed "The blank start page"
vk changeset:add --bump patch --body-file note.md
vk changeset:status
vk changeset:version --dry-run
vk changeset:notes v1.2.0
vk npm:pack:smoke
vk npm:list-published-versions
vk npm:resolve-publish-dist-tag 1.0.1
vk npm:publish:local --dry-run
vk npm:deprecate:reservation --dry-run
vk npm:trust --dry-run
vk npm:release --yes
vk npm:publish:worker --dry-run
```

`changeset:add` works on feature, bugfix, hotfix and support branches, and `changeset:version` on release and hotfix branches, where it also brings the new version into `package-lock.json` and leaves the other lines alone. `npm:deps:outdated --strict` leaves out the updates that `.github/dependabot.yml` skips, wildcards such as `expo-*` included, and `gf:release:start` asks for the same unless you pass `--allow-outdated`.

`changeset:add` writes the whole text for you: an emoji title, a table of contents, and a list for each of `--added`, `--changed`, `--fixed`, `--removed` and `--note`. `--diagram-file` adds a Mermaid diagram. Without options it asks for each part.

```markdown
✨ Add a login

- [✨ Added](#-added)
- [🐛 Fixed](#-fixed)

#### ✨ Added

- ✨ A form with a passkey

#### 🐛 Fixed

- 🐛 The blank start page
```

The changelog copies this text, so it looks the same there. `changeset:version` also gives the headings of the changelog an emoji and points every table of contents at its own section. It stops for a changeset without emojis or lists, unless you pass `--allow-plain`.

`changeset:notes` prints the changelog text of one version, without its tables of contents. The release workflow of this repo puts it on the GitHub Release page.

```mermaid
flowchart LR
    L["npm:publish:local, once"] --> T["npm:trust, once"]
    T --> G["Tag a release"]
    G --> R["Workflow runs npm:release --yes"]
    R --> N["npm, with provenance"]
```

`npm:release` runs the `build` task and publishes the version in `package.json`, unless npm already has it. A fix for an old line gets a tag such as `line-v1`, so `latest` stays on the highest version. Nothing is published without `--yes` or your answer.

After the first real release, `npm:deprecate:reservation` marks the placeholders `0.0.0` and `0.0.0-stage` as deprecated. It refuses a version that is still `latest`.

## 📋 The board

```bash
vk gh:project:inspect
vk gh:project:init --dry-run
vk gh:project:init --yes --json
vk gh:issue:list
vk gh:issue:list --status ready --role shilpi --json
vk gh:issue:list --status done --repo app
vk gh:issue:list --assignee @me
vk gh:issue:list --if-changed W1sib3Jnc --json
vk gh:issue:view 12
vk gh:issue:view 12 --repo app --json
vk gh:issue:move 12 --status ready
vk gh:issue:claim 12 --agent claude --role shilpi --json
vk gh:issue:claim 12 --agent claude --lease 30 --json
vk gh:issue:renew 12 --claim 0b9d1c1e-7a52-4d0c-9f39-3f4f6a1f2b11
vk gh:issue:claim 12 --agent agy --lease 30 --take-over
vk gh:issue:move 12 --status in-review --dry-run
```

The board is built from `.github/project.json`, or from a built-in one. A repo without GitHub uses `.agents/tasks.json` for `list`, `view`, `claim` and `move`. All worktrees of a repo share the file of the main checkout:

```json
{ "tasks": [{ "id": 12, "title": "Add login", "status": "ready" }] }
```

```mermaid
stateDiagram-v2
    state "in-progress" as doing
    state "in-review" as review
    backlog --> ready
    ready --> doing: claim
    doing --> review
    review --> done
    review --> doing
    doing --> ready
    done --> ready
    ready --> backlog
```

`gh:issue:list` shows the open issues of every repo on the board, the most urgent first. `--status done` lists the closed ones instead.

To watch the board, pass the `etag` of one list to the next with `--if-changed`. When nothing changed, the answer is `"changed": false` and costs nothing of your GitHub rate limit. `etag` is `null` when there is none, so leave the option out then:

```json
{ "ok": true, "changed": false, "etag": "W1sib3Jnc", "warnings": [] }
```

`gh:issue:move` also puts an issue on the board when it is not there yet. Every open card can also go to `blocked`, and from there to `backlog`, `ready` or `in-progress`. When two agents claim the same card, the earliest claim comment wins and the other one gets exit code `2`. When GitHub fails halfway, `vk` takes the claim back. If it cannot do that either, the next claim after ten minutes clears the leftover.

### A claim that ends by itself

A claim with `--lease <minutes>` ends when its agent stops renewing it. `gh:issue:claim` prints the `claim.id`, and `gh:issue:renew` takes it. Renew about three times per lease. Exit code `2` means that the claim no longer counts, so the agent has to stop. Without `--lease` a claim never ends, as before.

```mermaid
flowchart LR
    C["claim --lease 30"] --> W["Work"]
    W --> R{"renew"}
    R -- "0" --> W
    R -- "2" --> S["Stop"]
    W -- "agent is gone" --> E["Lease ends"]
    E --> T["claim --take-over"]
```

`--take-over` claims a card in progress whose lease has ended. It never touches the branch or the worktree of the old agent. `gh:issue:view` shows the claim with its device and when it ends. The device is a random name such as `device-3fa1c09b`, kept in `~/.vishwakarma/device`, because everybody can read a claim. `--device` sets another one.

## 🐙 GitHub settings as code

```bash
vk gh:account:list
vk gh:account:list --organizations --json
vk gh:work:list
vk gh:work:list --account work --ignore secret-org --ignore acme/sandbox --json
vk gh:codeowners --dry-run
vk gh:label:sync --dry-run
vk gh:label:sync --migrate --yes --json
vk gh:org:audit --json
vk gh:org:ruleset --dry-run
vk gh:org:ruleset --yes
vk gh:repo:create acme/app --private --dry-run
vk gh:repo:visibility --public --dry-run
```

`gh:account:list` shows the accounts that GitHub CLI is signed in to, and never prints a token. With `--organizations` it also reads the names of the organizations of each account, and nothing else about them, so a person can choose what to leave out before `gh:work:list` reads the rest. `organizations` is `null` where the names could not be read, with the reason as a warning. Commands that read GitHub take `--account <login>` to use one of them for that run without changing the active account of `gh` (for example `vk gh:pr:list --account work` or `vk gh:issue:list --account work --assignee @me`). The token goes only to the started `gh` process via `GH_TOKEN`, never into a file, a log or an error.

`gh:work:list` reads the organizations, projects, repos, open issues and open pull requests of the account in pages, and skips archived repos and repos with no open items. Repeat `--ignore <owner>` to leave out an organization (`secret-org`) or a repo (`acme/sandbox`). Nothing about an ignored organization is requested from GitHub apart from its name in `user/orgs`, and nothing about an ignored repo is requested apart from its entry in its owner's repo list. When a part cannot be read (for example because a token lacks `read:project`), it keeps going and reports what it could not read and why in `unreadable` and as warnings.

`gh:repo:create` pushes `main` and `develop` and allows merge commits only. Both `gh:repo` commands need `--public` or `--private`, and `gh:repo:visibility` says what the change means before it asks.

`gh:label:sync` reads `.github/labels.json`. Give a label `"aliases": ["old name"]`, and `--migrate` moves the issues over before it removes the old label. Labels that are not in the file are kept.

```mermaid
flowchart LR
    R["gh:org:ruleset"] --> P{"Private repo on GitHub Free?"}
    P -- no --> S["Ruleset: pull requests only"]
    P -- yes --> W["Workflow that reports direct pushes"]
```

These commands use your own `gh` sign-in. `gh:project:init` also needs the `project` permission: `gh auth refresh -s project`.

## 🚀 Deployments

```bash
vk deploy:init --dry-run
vk deploy:init --yes --json
vk deploy:init --provider digitalocean-app-platform --context work --yes --json
vk deploy:list
vk deploy:list --env production --json
vk deploy:list web --context personal --json
vk deploy:logs
vk deploy:logs api --env production --limit 20 --seconds 5 --json
vk deploy:logs web --context work --limit 20 --json
```

`vk.json` can name deployment targets under `deployments`, each with a provider, an app, an optional config path, an optional CLI context and its environments. Providers sit behind one interface: `cloudflare-workers` and `digitalocean-app-platform`. `deploy:init`, `deploy:list` and `deploy:logs` never deploy anything. [Other commands do](#deploy-and-roll-back).

```json
{
  "deployments": {
    "api": {
      "provider": "cloudflare-workers",
      "app": "my-api",
      "config": "wrangler.jsonc",
      "environments": ["staging", "production"]
    },
    "web": {
      "provider": "digitalocean-app-platform",
      "app": "my-web-app",
      "config": ".do/app.yaml",
      "context": "work",
      "environments": []
    }
  }
}
```

`vk deploy:init` detects `wrangler.jsonc`, `wrangler.json` or `wrangler.toml` for `cloudflare-workers`, or `.do/app.yaml`, `.do/app.yml`, `app.yaml` or `app.yml` for `digitalocean-app-platform` (or `--config <path>`), and writes the matching target into `.vishwakarma/vk.json`. Pass `--name <name>` to pick another target key, `--provider <id>` to select a provider explicitly, or `--context <name>` to store a `doctl` auth context for a DigitalOcean target.

`vk deploy:list` reads the deployed versions of each configured target and environment:

- On `cloudflare-workers`, it runs `wrangler versions list --json` and `wrangler deployments list --json` to mark the active traffic percentage.
- On `digitalocean-app-platform`, it runs `doctl apps list --output json` when `app` is a name rather than a UUID, and then `doctl apps list-deployments <app-id> --output json` to list deployments and mark the `ACTIVE` deployment.

If one environment or target fails to read, it keeps going and reports the problem as a warning with exit code `1`.

`vk deploy:logs` reads recent logs and hides tokens and secrets in the output:

- On `cloudflare-workers`, it runs `wrangler tail --format json` for `--seconds <n>`, keeping up to `--limit <n>` entries. Raw tail events are not included in the output.
- On `digitalocean-app-platform`, it runs `doctl apps logs <app-id> --tail <limit>` (resolving an app name with `doctl apps list --output json` first when needed).

When a target has multiple environments, pass `--env <name>`. When a repo has more than one target, pass the target name. For DigitalOcean App Platform, pass `--context <name>` on any `deploy:*` command (or set `context` on the target in `vk.json`) to use another `doctl` auth context. `vk` only passes `--context <name>` to `doctl` and never runs `doctl auth switch`, so the active context never changes.

`vk` looks for `wrangler` and `doctl` first in `node_modules/.bin` of the repo root and then on `PATH`.

> **Tested with pretend answers only**: Automated tests mock `wrangler` and `doctl` output. Running `vk deploy:list` and `vk deploy:logs` against live Cloudflare or DigitalOcean accounts has not been verified yet.

### Deploy and roll back

```bash
vk deploy:preview --env staging
vk deploy:run --env staging --dry-run
vk deploy:run --env staging --yes
vk deploy:run --env production
vk deploy:rollback --env staging
vk deploy:rollback --env production --to 11111111-1111-4111-8111-111111111111
vk deploy:secret list --env staging
vk deploy:secret set API_KEY --env staging
```

```mermaid
flowchart TD
    C["A change"] --> P{"Production?"}
    P -- no --> Y["Your yes, or --yes"]
    P -- yes --> A{"Does an agent run it?"}
    A -- yes --> X["Refused"]
    A -- no --> T["You type the name of the app, in a terminal, each time"]
    Y --> W["Wrangler runs"]
    T --> W
```

- **Production** is every environment whose name does not clearly say otherwise, such as `staging`, `dev`, `test`, `qa`, `preview`, `sandbox` or `demo`, also with more behind a dash. A target without environments is production too. `--yes` does not replace the typed name.
- **The environment** is never guessed. When a target has environments, pass `--env`.
- **`deploy:preview`** uploads the branch to a test address that is made from its name. No visitor sees it. A preview of production uses the data and the secrets of production, so it says so and refuses an agent.
- **`deploy:run`** deploys what is in the folder. Production only gets what is committed. Wrangler stops when somebody changed the app on the website of Cloudflare in the meantime.
- **`deploy:rollback`** goes to the last version that ran alone, or to the one in `--to`. Only the code goes back. Data in KV, D1, R2, queues and Durable Objects, and the secrets, stay as they are.
- **`deploy:secret`** lists names only. For a new value Wrangler itself asks in your terminal, so `vk` never has it, and no log or file does either.
- `--dry-run` shows the exact command of Wrangler and starts nothing.
- **On `digitalocean-app-platform`** the same commands work, with these differences. `vk` does not handle secrets there yet.
  - `deploy:run` builds the branch or the image that the app is set to, not your folder. When there is no app yet, it creates one from the spec.
  - `deploy:preview` creates a second app for the pushed branch, without the domains, the secrets and the alerts of the first one. It refuses an app with a real database. `vk deploy:preview --remove` deletes it again.
  - `deploy:rollback` deploys the earlier image tag again. An app that is built from a branch, or from the tag `latest`, has no such tag, so `vk` says what to do instead.
  - What costs money is said first. A person types the name of the app each time, and `--yes` does not replace that.
- An agent is known by the variables that its tool sets, such as `CLAUDECODE`. This stops mistakes, not somebody who removes them, so give agents no sign-in that can deploy to production.

## 🔁 Global and pinned copies

```bash
vk alias remove --dry-run
vk alias remove --yes
```

A global `vk` looks for `@itsaorg/vishwakarma` in the repo and hands off to it, so each repo runs the version it pins. vk 0.2 could also add a command named `devenv`. `vk alias remove` deletes it, and leaves any other `devenv` alone.

```mermaid
flowchart LR
    G["Global vk"] --> Q{"Does the repo pin a copy?"}
    Q -- yes --> L["Run that copy"]
    Q -- no --> S["Run the global one"]
```
