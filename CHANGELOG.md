# @itsaorg/vishwakarma

## 0.12.0

### ✨ Minor Changes

- 68be9e0: 🚀 Deploy and roll back on DigitalOcean

  - [✨ Added](#-added)
  - [🔒 Security](#-security)

  #### ✨ Added
  - ✨ vk deploy:run builds an app on the App Platform again, or creates it from its spec
  - ✨ vk deploy:preview creates a test app for a branch, and --remove deletes it
  - ✨ vk deploy:rollback deploys the earlier image tag again

  #### 🔒 Security
  - 🔒 What costs money is said first, and a person confirms it each time. --yes does not replace that, and an agent is refused
  - 🔒 A preview never uses a real database, and it does not get the secrets of the app

- 58ae826: ⚡ Check once, at the commit

  - [✨ Added](#-added-1)
  - [🔧 Changed](#-changed)

  #### ✨ Added
  - ✨ A push skips a command that passed for exactly the same files at the commit, and says so
  - ✨ This counts for every worktree of the repo, so a release goes back into develop without a second run
  - ✨ vk hook run pre-push --json lists the skipped commands under skipped

  #### 🔧 Changed
  - 🔁 The commands run again after git commit --no-verify, a rebase or a merge with other files
  - 🔧 The commands run again when a new or changed file lay beside the commit
  - ⚡ The tests of this repo run about twice as fast, and GitHub runs the full check only for releases, hotfixes, forks and Dependabot

## 0.11.0

### ✨ Minor Changes

- 2a2f60e: ✨ Read deployments on Cloudflare Workers

  - [✨ Added](#-added-2)

  #### ✨ Added
  - ✨ `vk.json` supports `deployments` targets (provider, app, optional config path and environments), described in `schema/vk.schema.json`
  - ✨ Deployment providers sit behind one `DeployProvider` interface in `src/deploy/providers.ts`, with `cloudflare-workers` as the first provider
  - ✨ `vk deploy:init` detects `wrangler.jsonc`, `wrangler.json` or `wrangler.toml` and writes a target into `.vishwakarma/vk.json`
  - ✨ `vk deploy:list` and `vk deploy:logs` show apps, versions (with active traffic percentages) and recent logs, also with `--json`, without deploying anything

- ad0945e: 🚀 Deploy and roll back on Cloudflare

  - [✨ Added](#-added-3)
  - [🔒 Security](#-security-1)
  - [🐛 Fixed](#-fixed)

  #### ✨ Added
  - ✨ vk deploy:preview puts a branch on a test address
  - ✨ vk deploy:run deploys an environment, and --dry-run shows the exact command
  - ✨ vk deploy:rollback goes back to an earlier version, and says first that data is not undone
  - ✨ vk deploy:secret lists the names of secrets, and sets one without ever seeing its value

  #### 🔒 Security
  - 🔒 Production asks a person in a terminal each time. --yes does not replace that, and an agent is refused

  #### 🐛 Fixed
  - 🐛 The deploy commands work on Windows in a folder with spaces in its name

- 9c4ea45: ✨ Read deployments on DigitalOcean App Platform

  - [✨ Added](#-added-4)

  #### ✨ Added
  - ✨ digitalocean-app-platform provider backed by read-only doctl commands
  - ✨ vk deploy:init detects .do/app.yaml, .do/app.yml, app.yaml and app.yml
  - ✨ Optional doctl auth context support via target context in vk.json and --context on deploy:init, deploy:list and deploy:logs without switching the active context
  - ✨ vk deploy:list and vk deploy:logs resolve app names to UUIDs through doctl apps list --output json when needed

### 🩹 Patch Changes

- 02cebd1: 🐛 Say who blocks an app

  - [🐛 Fixed](#-fixed-1)

  #### 🐛 Fixed
  - 🐛 vk machine uninstall does not try to remove Microsoft Edge where Windows refuses it, and says why
  - 🐛 A failed update of OBS Studio names the programs that hold its files, such as a browser that loaded its virtual camera

## 0.10.0

### ✨ Minor Changes

- 6235ca9: 🗑️ Remove tools and apps

  - [✨ Added](#-added-5)
  - [📌 Good to know](#-good-to-know)

  #### ✨ Added
  - ✨ vk machine uninstall removes tools and apps with the package manager that installed them. It shows the exact commands first and asks
  - ✨ vk machine list --json says with canUninstall what can be removed

  #### 📌 Good to know
  - 📌 Node.js, Git, vk and brk are never removed, and neither is anything that no package manager reports
  - 📌 Files and settings of an app can stay behind

- 2df9023: ✨ Show CPU, memory and GPU load with vk machine load

  - [✨ Added](#-added-6)

  #### ✨ Added
  - ✨ `vk machine load` shows processor, memory and each graphics card, also with `--json`
  - ✨ Windows reads GPU engine counters without administrator rights and `nvidia-smi` for memory and temperature
  - ✨ Linux uses `nvidia-smi` or AMD `gpu_busy_percent`, and macOS uses `ioreg`
  - ✨ Values that cannot be read stay `null` with a reason and are never guessed

- 9d4a3ae: ✨ Work with several GitHub accounts

  - [✨ Added](#-added-7)

  #### ✨ Added
  - ✨ `vk gh:account:list` shows the signed-in GitHub CLI accounts, also with `--json`, and never a token
  - ✨ Commands that read GitHub (`info`, `gh:project:inspect`, `gh:issue:list`, `gh:issue:view`, `gh:org:audit`, `gh:pr:list`, `gh:pr:checks`, `gh:pr:dependabot list`, `gh:run:watch`, `gh:run:logs`, `gh:release:status`) take `--account <login>` without changing the active account of `gh`

- b2d8a53: ✨ List all GitHub work with vk gh:work:list

  - [✨ Added](#-added-8)

  #### ✨ Added
  - ✨ `vk gh:work:list` lists organizations, projects, repos, open issues and open pull requests of an account in pages, also with `--json` and `--account <login>`
  - ✨ `--ignore <owner>` leaves out an organization or `owner/repo` before anything about it is requested from GitHub (apart from its name in `user/orgs` or its owner's repo list)
  - ✨ Unreadable resources are reported in `unreadable` and as warnings without stopping the rest of the listing

- b7853ef: 🏢 See the names of your organizations

  - [✨ Added](#-added-9)

  #### ✨ Added
  - ✨ `vk gh:account:list --organizations` also lists the names of the organizations of each signed-in account, and asks GitHub for nothing else about them

## 0.9.1

### 🩹 Patch Changes

- 3dbc3da: 🩹 Say when winget cannot update an app

  - [✨ Added](#-added-10)
  - [🐛 Fixed](#-fixed-2)

  #### ✨ Added
  - ✨ -v shows the version, and -V still works

  #### 🐛 Fixed
  - 🐛 vk machine update no longer calls an app up to date when winget knows a newer version that it cannot install
  - 🐛 npm asks the registry again, so a version that was just published is found

## 0.9.0

### ✨ Minor Changes

- 4590609: ✨ Add Wrangler and doctl to the tools

  - [✨ Added](#-added-11)

  #### ✨ Added
  - ✨ wrangler and doctl installers under the cloud group (on request only)
  - ✨ vk machine signin support for wrangler login and doctl auth login

### 🩹 Patch Changes

- 53c61fd: 🩹 Say why an update failed on Windows

  - [🔧 Changed](#-changed-1)
  - [🐛 Fixed](#-fixed-3)

  #### 🔧 Changed
  - 🔧 A download that stopped is tried once more before it counts as a failure

  #### 🐛 Fixed
  - 🐛 A failed winget run now says what went wrong and what to do, instead of only the command and a number
  - 🐛 When the installer of Git stops, vk names the programs that use Git

## 0.8.0

### ✨ Minor Changes

- a7a37a8: ✨ Desktop apps of Claude and Antigravity are optional

  - [🔧 Changed](#-changed-2)

  #### 🔧 Changed
  - 🔧 `--profile full` no longer installs `claude-desktop` and `agy-desktop`. Their id still does
  - 🔧 The terminal tool `grok-build` is shown as Grok Build CLI, and `grok-build-desktop` is the app that was Cursor

- bb4e614: ✨ Popular apps, and one list of everything with its updates

  - [✨ Added](#-added-12)
  - [🔧 Changed](#-changed-3)

  #### ✨ Added
  - ✨ `vk machine list` shows every tool and app with its version and its update, and filters by kind
  - ✨ 72 popular apps, such as `google-chrome`, `spotify`, `vlc` and `zoom`. Only their id installs them
  - ✨ `vk machine update vishwakarma` updates `vk` itself

  #### 🔧 Changed
  - 🔧 A release without an issue gives no warning any more, only a hotfix does

## 0.7.0

### ✨ Minor Changes

- 519e84f: ✨ Finish a hotfix or a release in one go

  - [✨ Added](#-added-13)
  - [🔧 Changed](#-changed-4)
  - [🐛 Fixed](#-fixed-4)

  #### ✨ Added
  - ✨ A hotfix also goes into every open release branch, or `vk` says which one still needs it
  - ✨ When `develop` takes only pull requests, `finish` and `gh:pr:review:merge` open the one for the way back, wait for its checks and merge it
  - ✨ The plan of both commands names the tag, the workflow that it starts, and the way back into `develop`

  #### 🔧 Changed
  - 🔧 `gh:issue:create` suggests `gf:bugfix:start` for a bug
  - 🔧 A release or hotfix without an issue gives a warning
  - 🔧 The commands of the `pre-push` hook do not run for a deleted branch, or for a tag on a commit that is on `main` already

  #### 🐛 Fixed
  - 🐛 `changeset:version` changes only the versions and dependency ranges of your own packages in `package-lock.json`

## 0.6.0

### ✨ Minor Changes

- e3b153f: 📋 List every command for other programs

  - [✨ Added](#-added-14)

  #### ✨ Added
  - ✨ `vk commands` lists every command. With `--json` it has the arguments and options too
  - ✨ It says for each command whether it only looks, changes something, or needs a person in a terminal

### 🩹 Patch Changes

- 7dcdc10: 📚 Guides for every step and every command

  - [📌 Good to know](#-good-to-know-1)

  #### 📌 Good to know
  - 🧭 A [step-by-step guide](https://github.com/itsaorg/vishwakarma/blob/main/docs/GUIDE.md) goes from an empty machine to a release
  - 📚 [One page](https://github.com/itsaorg/vishwakarma/blob/main/docs/COMMANDS.md) has every command with its arguments and options

## 0.5.0

### ✨ Minor Changes

- 70d2f7e: 📥 Clone a repo with vk

  - [✨ Added](#-added-15)

  #### ✨ Added
  - ✨ `vk vcs clone acme/app` clones a repo, starts on `develop`, and sets up the commit template and the hooks
  - ✨ In a terminal it offers to run the setup of the repo. It never does that without a yes
  - 🔒 A folder with files is never touched, a failed clone leaves nothing behind, and an address with a password is refused

- 3994f89: 👉 Guide typed Git commands to their vk version

  - [✨ Added](#-added-16)
  - [📌 Good to know](#-good-to-know-2)

  #### ✨ Added
  - ✨ `vk guide on` shows the `vk` command when somebody types the `git` or `gh` one. It works in Bash, Zsh, PowerShell and Claude Code
  - ↩️ `vk guide off` leaves every file as it was, and `vk guide status` shows where it is on

  #### 📌 Good to know
  - 📌 `command git` skips the guide once

- 3b00ce6: 🏹 Install Barbarik with the other tools

  - [✨ Added](#-added-17)
  - [📌 Good to know](#-good-to-know-3)

  #### ✨ Added
  - ✨ `vk machine install` installs `barbarik` with the base set, and `vk machine update` updates it. CI leaves it out unless you name it

  #### 📌 Good to know
  - 📌 Run `brk setup` afterwards. It needs Barbarik 0.2 or newer

### 🩹 Patch Changes

- 0020ded: 🧩 Put Git and GitHub behind two ports

  - [🔧 Changed](#-changed-5)
  - [📌 Good to know](#-good-to-know-4)

  #### 🔧 Changed
  - 🔧 When a pull request or an issue cannot be opened, the message now has the reason from `gh`

  #### 📌 Good to know
  - 📌 Commands and `--json` answers stay the same. Inside, only one adapter each talks to Git and GitHub, so another system can be added later

## 0.4.0

### ✨ Minor Changes

- d2bf42a: ✨ Let a claim end when its agent is gone

  - [✨ Added](#-added-18)
  - [📌 Good to know](#-good-to-know-5)

  #### ✨ Added
  - ✨ `vk gh:issue:claim --lease <minutes>` makes a claim that ends unless it is renewed
  - ✨ `vk gh:issue:renew` keeps such a claim, and exits with `2` when it no longer counts
  - ✨ `vk gh:issue:claim --take-over` claims a card in progress whose lease has ended
  - ✨ `vk gh:issue:view` shows the claim with its device, its last sign of life and its end

  #### 📌 Good to know
  - 📌 A claim without `--lease` never ends, as before
  - 🔒 The device in a claim is a random name, so it says nothing about the computer

- 78c00d0: ✨ List issues and pull requests by person

  - [✨ Added](#-added-19)

  #### ✨ Added
  - ✨ `vk gh:pr:list` lists the open pull requests, with `--assignee`, `--author` and `--reviewer`. It shows the checks, the review and conflicts of each one
  - ✨ `vk gh:issue:list --assignee <login>` shows only the cards of one person
  - ✨ `@me` stands for the account that is signed in

- adca393: ✨ Check and open the sign-ins of the tools

  - [✨ Added](#-added-20)

  #### ✨ Added
  - ✨ `vk machine signin` shows whether the GitHub CLI, Claude Code, Antigravity and Grok Build are signed in, and opens the sign-in of each one that is not
  - ✨ `--check`, `--json` and runs without a terminal only report. The exit code is `2` while a tool is not signed in
  - 🔒 The tools do the sign-in themselves, so `vk` never sees a password or a token, and never prints the account

- 4418fd0: ✨ Show what each command does

  - [✨ Added](#-added-21)
  - [🔧 Changed](#-changed-6)

  #### ✨ Added
  - ✨ In a terminal, each command shows a box, its steps, and a closing box with the result and the time
  - ✨ `--quiet` shows only the result

  #### 🔧 Changed
  - 🔧 `--verbose` shows every program that `vk` runs, with its time, exit code and output
  - 🔒 Tokens and passwords are hidden in all of it, and the output of a sign-in check is never shown
  - 📌 `--json`, CI and runs without a terminal print the same as before

### 🩹 Patch Changes

- 99a89a7: 🩹 Give a card back when a claim fails halfway

  - [🐛 Fixed](#-fixed-5)

  #### 🐛 Fixed
  - 🐛 `vk gh:issue:claim` undoes its comment and the board status when GitHub fails in the middle
  - 🐛 A leftover claim comment on a card that is still Ready no longer blocks it: the next claim after ten minutes clears it

- df42732: 🩹 Leave no branch behind when a worktree cannot be made

  - [🐛 Fixed](#-fixed-6)

  #### 🐛 Fixed
  - 🐛 `vk gf:<type>:start --worktree` removes the new branch when its folder cannot be made, so the same command works on the second try

- 2730630: 🩹 Clear a lock that a killed process left on the local board

  - [🐛 Fixed](#-fixed-7)

  #### 🐛 Fixed
  - 🐛 A `.agents/tasks.json.lock` whose process is gone, or that is over a minute old, no longer blocks `claim` and `move`
  - 🐛 A lock that is in use still ends with exit code `2`

- 1d0a17f: 🩹 Share one local board between the worktrees of a repo

  - [🐛 Fixed](#-fixed-8)

  #### 🐛 Fixed
  - 🐛 Every worktree reads and changes the `.agents/tasks.json` of the main checkout, so two agents can no longer claim the same card

## 0.3.1

### 🩹 Patch Changes

- 5192dd6: 📦 Accept a main from another package

  - [🐛 Fixed](#-fixed-9)

  #### 🐛 Fixed
  - 📦 `vk npm:pack:smoke` accepts a `main` that names a file of a dependency, such as `expo-router/entry` in Expo apps. A missing file of the package itself still fails

- 923e49d: 🃏 Read every rule in dependabot.yml

  - [🐛 Fixed](#-fixed-10)

  #### 🐛 Fixed
  - 🃏 `vk npm:deps:outdated` and `vk gf:release:start` understand wildcards in `.github/dependabot.yml`, such as `expo-*` and `@react-native/*`
  - 🎚️ Major, minor and patch rules each cover only their own kind of update. Before, a skipped major also hid a minor that was behind
  - 🚫 A rule without `update-types` skips every update of that package, as Dependabot does

## 0.3.0

### ✨ Minor Changes

- 37a8899: 🧩 Gaps found while moving a repo to vk

  - [✨ Added](#-added-22)
  - [🐛 Fixed](#-fixed-11)

  #### ✨ Added
  - 🏷️ `vk npm:deprecate:reservation` marks the placeholder versions `0.0.0` and `0.0.0-stage` on npm as deprecated. It refuses a version that is still `latest`.
  - 💬 `hooks` takes `commit-msg`. Each command gets the file with the commit message as its last argument, and `vk hook install` writes that hook when it has commands.

  #### 🐛 Fixed
  - 🐶 `vk git:setup` no longer fails outside a git repo, so it can run in the `prepare` script of a Docker build.

- 172f996: 📁 vk keeps its files in .vishwakarma

  - [✨ Added](#-added-23)
  - [🔧 Changed](#-changed-7)
  - [🗑️ Removed](#️-removed)
  - [📌 Good to know](#-good-to-know-6)
  - [🔁 How it works](#-how-it-works)

  #### ✨ Added
  - 🚚 `vk config migrate` moves the config of vk 0.2 to the new place. It has `--dry-run`, and it stops when two configs differ.

  #### 🔧 Changed
  - 📁 The config is `.vishwakarma/vk.json`. The key in `package.json` is `vishwakarma`.
  - 📐 The JSON Schema is `schema/vk.schema.json`.
  - 📥 Verified downloads go to `~/.vishwakarma/bin`. `vk machine update` moves the ones in `~/.devenv/bin`.
  - 🩺 The check `path:devenv-bin` of `vk doctor` is now `path:vk-bin`.
  - 🧩 In the library, `devenvConfigSchema` is now `vkConfigSchema`, and the type `DevenvConfig` is now `VkConfig`.

  #### 🗑️ Removed
  - 🗑️ `vk alias install` is gone, so `vk` no longer adds a `devenv` command. `vk alias remove` stays, to clean up an old one.

  #### 📌 Good to know
  - ⚠️ A repo set up with vk 0.2 keeps working with a warning. Run `vk config migrate` in it and commit the change.
  - 🔁 vk 0.2 cannot read the new file, so update the version a repo pins before you migrate it.

  #### 🔁 How it works

  ```mermaid
  flowchart LR
      O["📁 .devenv/devenv.json"] --> M["🚚 vk config migrate"]
      K["📦 devenv key in package.json"] --> M
      M --> N["✅ .vishwakarma/vk.json"]
      O -. "until then: read, with a warning" .-> V["vk"]
      N --> V
  ```

- 4090814: ✨ List and read board cards

  - [✨ Added](#-added-24)
  - [📌 Good to know](#-good-to-know-7)

  #### ✨ Added
  - ✨ `vk gh:issue:list` lists the open cards of every repo on the board, the most urgent first. Filter them with `--status`, `--role`, `--agent` and `--repo`
  - ✨ `vk gh:issue:view` shows one card with its text and the agent that claimed it
  - ✨ `--if-changed` asks again without using up the GitHub rate limit when nothing changed

  #### 📌 Good to know
  - 📌 Both commands also read `.agents/tasks.json` in a repo without GitHub

- 17eac3c: ✨ Show the hardware profile on its own

  - [✨ Added](#-added-25)
  - [📌 Good to know](#-good-to-know-8)

  #### ✨ Added
  - ✨ `vk machine profile` prints CPU, RAM, GPUs, free disk space, model folders and the model tier

  #### 📌 Good to know
  - 📌 It runs no checks, so it exits with 0 where `vk doctor` finds a problem

- 6270714: ✨ Create issues from files

  - [✨ Added](#-added-26)
  - [📌 Good to know](#-good-to-know-9)

  #### ✨ Added
  - ✨ `vk gh:issue:seed --dir <folder>` creates one issue for each Markdown file, with labels, people, a milestone and board fields

  #### 📌 Good to know
  - 📌 It checks everything before the first issue, and can run again after a failure without making doubles

## 0.2.2

### 🩹 Patch Changes

- 0d068ae: 🚀 Prettified GitHub Release pages

  - [✨ Added](#-added-27)
  - [🔧 Changed](#-changed-8)
  - [📌 Good to know](#-good-to-know-10)
  - [🔁 How it works](#-how-it-works-1)

  #### ✨ Added
  - 📖 `vk changeset:notes` prints the changelog text of one version, for its GitHub Release page.

  #### 🔧 Changed
  - 🚀 The release page of `vk` itself shows that text above the list of pull requests.

  #### 📌 Good to know
  - 🔗 The tables of contents stay out of it, because GitHub cannot link to a heading on a release page.

  #### 🔁 How it works

  ```mermaid
  flowchart LR
      C["📖 CHANGELOG.md"] --> N["vk changeset:notes"]
      N --> P["🚀 GitHub Release page"]
      G["Generated list of pull requests"] --> P
  ```

## 0.2.1

### 🩹 Patch Changes

- e5fae11: 🎨 Prettified changesets and changelog

  - [✨ Added](#-added-28)
  - [🔧 Changed](#-changed-9)
  - [🐛 Fixed](#-fixed-12)
  - [📌 Good to know](#-good-to-know-11)
  - [🔁 How it works](#-how-it-works-2)

  #### ✨ Added
  - 📝 `vk changeset:add` writes an emoji title, a table of contents and a list for each of `--added`, `--changed`, `--fixed`, `--removed` and `--note`.
  - 💬 Without options it asks for each part, one point at a time.
  - 🗺️ `--diagram-file` adds a Mermaid diagram.

  #### 🔧 Changed
  - 📖 `vk changeset:version` gives the headings of the changelog an emoji.
  - 🚫 A plain changeset is refused by `changeset:add`, shown by `changeset:status`, and stops `changeset:version`. `--allow-plain` goes on.

  #### 🐛 Fixed
  - 🔗 The tables of contents in the changelog lead to their own section. Before, every one led to the first section of that name.

  #### 📌 Good to know
  - ⚠️ A script that passes only `--bump` and `--summary` now also needs at least one point.

  #### 🔁 How it works

  ```mermaid
  flowchart LR
      A["📝 vk changeset:add"] --> N["Emoji title, contents and lists"]
      N --> C{"Pretty enough?"}
      C -- no --> F["🚫 Stops and says what is missing"]
      C -- yes --> V["🏷️ vk changeset:version"]
      V --> L["📖 CHANGELOG.md with emojis and working links"]
  ```

- 2b3e244: 🩹 A whole release without help

  - [🐛 Fixed](#-fixed-13)
  - [🔒 Stricter guard](#-stricter-guard)
  - [🔁 How it works](#-how-it-works-3)

  #### 🐛 Fixed
  - 📋 `vk gh:issue:move` puts an issue on the board when it is not there yet.
  - 🔢 `vk changeset:version` also updates `package-lock.json`.
  - 🧪 `vk gf:release:finish` no longer breaks the tests that a pre-push hook runs.
  - 💬 When its push fails, the message names both a hook and origin as the possible reason.

  #### 🔒 Stricter guard
  - 🛡️ Only the exact commit that `vk` made may go to `main` or `develop`. Before, anything a hook started could push there.

  #### 🔁 How it works

  ```mermaid
  flowchart LR
      P["Push to develop"] --> Q{"Is it the commit that vk just made?"}
      Q -- yes --> A["✅ Allowed"]
      Q -- no --> B["🚫 Blocked: open a pull request"]
  ```

## 0.2.0

### ✨ Minor Changes

- fff365a: 🐙 GitHub commands for pull requests, runs and issues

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

- 1333641: 🌿 Named tasks, git commands and a full Git Flow

  - [What is new](#what-is-new-1)
  - [How it fits together](#how-it-fits-together)
  - [What to know](#what-to-know-1)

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

- 2d5567d: 📦 npm and changeset commands

  - [What is new](#what-is-new-2)
  - [From a name to a release](#from-a-name-to-a-release)
  - [What to know](#what-to-know-2)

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

## 0.1.0

### ✨ Minor Changes

- 6932825: ✨ CLI core, local hand-off, config loader and modes

  - [What is new](#what-is-new-3)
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

  - [What is new](#what-is-new-4)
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
  - [How it fits together](#how-it-fits-together-1)
  - [What to know](#what-to-know-3)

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

  - [What is new](#what-is-new-5)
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

  - [What is new](#what-is-new-6)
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

  - [What is new](#what-is-new-7)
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

### 🩹 Patch Changes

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

  - [What is fixed](#what-is-fixed-1)

  #### What is fixed

  On a machine that has Python but no uv, `vk machine update` planned a uv command that would fail. It now gives the download page instead.

  ```mermaid
  flowchart LR
      U["machine update"] --> Q{"Is uv there?"}
      Q -- yes --> R["Update through uv"]
      Q -- no --> P["Give the download page"]
  ```
