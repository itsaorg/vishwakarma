# @itsaorg/vishwakarma

[![CI](https://github.com/itsaorg/vishwakarma/actions/workflows/ci.yml/badge.svg)](https://github.com/itsaorg/vishwakarma/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-26-brightgreen.svg)](https://nodejs.org/)

A DevOps and environment engine for the command line. I am building it to set up a machine, run a repo's tasks and hooks in any language, and drive Git Flow and GitHub Projects from one tool.

It is in early development and is not on npm yet. The command is `vishwakarma`, or `vk` for short.

## ⌨️ What works today

| Command              | What it does                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `vk info`            | Shows the repo, its config and whether it is local, personal or in an organization            |
| `vk doctor`          | Checks runtimes, tools, PATH, Git, GitHub sign-in and disk space, with a fix for each problem |
| `vk config init`     | Writes a first `.devenv/devenv.json`                                                          |
| `vk config validate` | Checks the config and names the field that is wrong                                           |
| `vk config schema`   | Prints the JSON Schema for editors                                                            |
| `vk alias install`   | Adds a `devenv` command, unless another `devenv` is on PATH                                   |

Every command takes `--yes`, `--json`, `--dry-run` and `--verbose`. A global `vk` hands off to the copy a repo pins, so each repo runs its own version.

## 📋 Requirements

- Node.js 26
- Git, and Git Flow AVH for the branch scripts
- On Windows, Git Bash

## 🚀 Work on it

```bash
npm run setup
npm run check
```

## 🤝 Contributing

See [CONTRIBUTING](https://github.com/itsaorg/vishwakarma/blob/main/.github/CONTRIBUTING.md).

## 📄 License

[Apache-2.0](LICENSE)
