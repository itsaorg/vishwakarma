# @itsaorg/vishwakarma

[![CI](https://github.com/itsaorg/vishwakarma/actions/workflows/ci.yml/badge.svg?event=pull_request)](https://github.com/itsaorg/vishwakarma/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-26-brightgreen.svg)](https://nodejs.org/)

`vk` sets up a machine, runs a repo's tasks and hooks in any language, and drives Git Flow and GitHub Projects. I built it so that people and coding agents can use the same commands in every repo.

![A global vk hands off to the copy a repo pins, which reads vk.json and then drives the machine, tasks and hooks, Git Flow and GitHub](https://raw.githubusercontent.com/itsaorg/vishwakarma/main/docs/images/overview.svg)

## 🚀 Quick start

You need Node.js 26 and Git.

```bash
npm install --global @itsaorg/vishwakarma
vk doctor
vk config init
vk machine install --dry-run
```

`vk doctor` checks the machine and gives a fix for each problem. `vk config init` writes a first `.vishwakarma/vk.json`. The last command shows what `vk machine install` would install.

To pin a version, add the package to the repo with `npm install --save-dev @itsaorg/vishwakarma`. A global `vk` then hands off to that copy.

## ⌨️ Commands

| Command                                                                           | What it does                                                                                   |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `vk doctor`, `vk info`                                                            | Check the machine and the repo                                                                 |
| `vk commands`                                                                     | List every command, with `--json` also for other programs                                      |
| `vk machine list`                                                                 | List every tool and popular app with its version and its update                                |
| `vk machine install`, `update`                                                    | Install or update tools with winget, Homebrew, apt and others                                  |
| `vk machine signin`                                                               | Show which tools are signed in, and sign in to the others                                      |
| `vk machine ssh`                                                                  | Create an SSH key, sign commits with it and add it to GitHub                                   |
| `vk machine profile`                                                              | Show the hardware and the size of local models that fit                                        |
| `vk machine load`                                                                 | Show the current CPU, memory and graphics card load                                            |
| `vk config init`, `validate`, `schema`, `migrate`                                 | Create, check or move `.vishwakarma/vk.json`                                                   |
| `vk vcs clone`                                                                    | Clone a repo, and set up its branches and hooks                                                |
| `vk guide on`, `vk guide off`, `vk guide status`                                  | Show the `vk` command when somebody types the `git` or `gh` one                                |
| `vk setup`, `check`, `build`, `test`, `dev`, `run <task>`                         | Run the tasks of the repo, in any language                                                     |
| `vk clean <paths>`                                                                | Delete build output that Git ignores                                                           |
| `vk hook install`, `run`                                                          | Guard `main` and `develop`, and run the hooks of the repo                                      |
| `vk gf:<type>:start`, `publish`, `finish`                                         | Git Flow for `feature`, `bugfix`, `hotfix`, `release` and `support`, with a worktree if wanted |
| `vk git:commit`, `git:pull`, `git:tag:version` and others                         | Everyday Git steps with the checks of Git Flow                                                 |
| `vk gh:pr:checks`, `gh:pr:review:merge`, `gh:pr:dependabot`                       | Wait for checks, then review and merge                                                         |
| `vk gh:run:watch`, `logs`, `rerun`, `gh:release:status`                           | Follow workflow runs and releases                                                              |
| `vk gh:issue:create`, `gh:issue:seed`, `gh:comment:create`, `gh:milestone:ensure` | Write issues, comments and milestones, or create issues from files                             |
| `vk gh:repo:create`, `gh:repo:visibility`                                         | Put a repo on GitHub, or change who can read it                                                |
| `vk gh:issue:list`, `gh:issue:view`, `gh:issue:claim`, `renew`, `gh:issue:move`   | List, read, claim and move the cards of the board                                              |
| `vk gh:project:init`, `gh:project:inspect`, `gh:label:sync`                       | Keep the board and the labels as code                                                          |
| `vk gh:codeowners`, `gh:org:audit`, `gh:org:ruleset`                              | Code owners and branch guards                                                                  |
| `vk npm:deps:add`, `update`, `remove`, `outdated`                                 | Change and check the dependencies                                                              |
| `vk changeset:add`, `status`, `version`                                           | Write changesets and turn them into a version                                                  |
| `vk npm:pack:smoke`, `npm:trust`, `npm:release`                                   | Check the package and publish it from a workflow                                               |
| `vk alias remove`                                                                 | Remove the `devenv` command that vk 0.2 could add                                              |

Three guides go further:

- [Step by step](https://github.com/itsaorg/vishwakarma/blob/main/docs/GUIDE.md), from an empty machine to a release
- [By topic](https://github.com/itsaorg/vishwakarma/blob/main/docs/USAGE.md), with examples and the reasons
- [Every command](https://github.com/itsaorg/vishwakarma/blob/main/docs/COMMANDS.md), with its arguments and options

You can also use `vk` from a page in your browser: [`brk ui`](https://github.com/itsaorg/barbarik/blob/main/docs/GUIDE.md) has a form for each command.

## 🤖 For agents and CI

- `--json` prints one JSON object on stdout. Logs go to stderr.
- `--yes` answers every question. Without a terminal, a command that would ask stops instead.
- `--dry-run` shows what would change, and changes nothing.
- Exit codes: `0` success, `1` error, `2` blocked by a policy or by somebody else's claim.

## 🔒 What it does not do

- It never changes the system PATH, only your user PATH and one line in your shell profile.
- It never overwrites an SSH key, a hook or a CODEOWNERS file that it did not write.
- It never asks for, stores or prints a token. GitHub access comes from your own `gh` sign-in.
- It runs a vendor's install script only from that vendor's own site, and shows it first.

## 🧪 Where it has been tested

I test it on Windows 11 and on Debian Linux. The macOS code has unit tests, but I have not run it on a Mac yet.

## 🤝 Contributing

See [CONTRIBUTING](https://github.com/itsaorg/vishwakarma/blob/main/.github/CONTRIBUTING.md).

## 📄 License

[Apache-2.0](LICENSE)
