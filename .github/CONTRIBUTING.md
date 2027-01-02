# Contributing

## 🗂️ Table Of Contents

- [Contributing](#contributing)
  - [🗂️ Table Of Contents](#️-table-of-contents)
  - [🧰 Prerequisites](#-prerequisites)
  - [📥 Clone and install](#-clone-and-install)
  - [🌱 Start a branch](#-start-a-branch)
  - [🧪 Scripts](#-scripts)
  - [🛠️ vk commands](#️-vk-commands)
  - [📁 Config and scripts](#-config-and-scripts)
  - [🐶 Prepare lifecycle](#-prepare-lifecycle)
  - [🚀 Setup (after clone)](#-setup-after-clone)
  - [💬 Commit messages](#-commit-messages)
  - [🪝 Husky hooks](#-husky-hooks)
  - [🐛 Open an issue](#-open-an-issue)
  - [🏷️ Labels](#️-labels)
  - [🔀 Open a pull request](#-open-a-pull-request)
  - [✅ Required check](#-required-check)
  - [📘 How-to FAQ](#-how-to-faq)

Follow the steps in order the first time. Later changes can start at [Start a branch](#-start-a-branch). Step-by-step tutorials live in [HOW-TO.md](HOW-TO.md).

## 🧰 Prerequisites

Install these before you clone:

1. Git.
2. Node.js at the version in `.nvmrc`. Check with `node -v`.
3. npm (it ships with Node).
4. The GitHub CLI (`gh`), signed in, for the commands that use GitHub.

`vk` checks all of this with `vk doctor`, and `vk machine install` installs what is missing.

You do not need a global TypeScript install. Project tools live in `devDependencies` and run through `npm run`.

## 📥 Clone and install

```bash
git clone <repository HTTPS URL>
```

```bash
cd <repository directory>
```

```bash
npm clean-install
```

`npm clean-install` installs the exact lockfile (same as the old `npm ci` alias; this repo uses the long name) and runs [`prepare`](#-prepare-lifecycle). Do not use `npm install` for a clean checkout unless a maintainer asked you to refresh the lockfile.

This repo uses its own `vk`. The guides write `vk <command>`; run it as `npm run vk -- <command>`, so it uses the code you have checked out. The install builds it.

## 🌱 Start a branch

Branches follow Git Flow: `main`, `develop`, `feature/`, `bugfix/`, `release/`, `hotfix/`, `support/`. Tags use the prefix `v`.

A feature or bugfix branch is named `feature/<issue>-<slug>` (or `bugfix/<issue>-<slug>`). The slug is kebab-case (`a-z`, `0-9`, single dashes), at most 50 characters, and leaves out the title prefix: issue #42 `✨ FR: Add login` starts `feature/42-add-login`.

```bash
vk gf:feature:start 42-add-login
```

It starts from the newest `develop` on GitHub, and stops when the issue is closed. With `--worktree` the branch gets its own folder. See [HOW-TO.md](HOW-TO.md) for the whole path.

When the change should bump the published package, run `vk changeset:add` on the branch and commit the new `.changeset/*.md` file with it. A feature is a minor or major version, a bugfix a patch. `vk changeset:version` runs only on `release/*` and `hotfix/*`. Tags (`v*`) start `.github/workflows/release.yml`.

Commands never run `git` or `gh` themselves. They use the ports in `src/vcs/version-control.ts` and `src/code-host/code-host.ts`, and only the adapters behind them call those programs.

Put product types under `src/`. Do not add a root `types/` directory. The published entry is `dist/`.

## 🧪 Scripts

`package.json` holds the commands of this repo. Every name starts with the tool, then an action (`tsc:typecheck`, `vitest:run`). Call them with `npm run`, not `tsc`, `eslint` or `vitest` directly. Every code file starts with the boxed banner: emoji title, what the file does, how to run or load it, and the Apache-2.0 copyright.

| Script                                                  | What it does                                                                                                                  | Writes files?                       |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `npm run setup`                                         | `npm clean-install`, which runs `prepare`                                                                                     | Yes, `node_modules/` and `dist/`    |
| `npm run check`                                         | The full gate: `check:fast`, then `vitest:coverage`, then `tsc:build`                                                         | Yes. The last step rebuilds `dist/` |
| `npm run check:fast`                                    | `tsc:typecheck`, `prettier:check`, `eslint:lint`, `layout:check`. They run at the same time, and remember what did not change | Only its cache in `node_modules/`   |
| `npm run vitest:changed -- origin/develop`              | Only the tests that the files you changed reach                                                                               | No                                  |
| `npm run vk -- <command>`                               | Runs the built `vk` of this repo                                                                                              | Depends on the command              |
| `npm run tsc:typecheck`                                 | Typecheck only (`tsc --noEmit`)                                                                                               | No                                  |
| `npm run tsc:emit`                                      | Emit JavaScript and declarations into `dist/`                                                                                 | Yes, `dist/`                        |
| `npm run tsc:build`                                     | `clean:dist`, then `tsc:emit`                                                                                                 | Yes, replaces `dist/`               |
| `npm run prettier:check`                                | Check formatting                                                                                                              | No                                  |
| `npm run prettier:write`                                | Rewrite formatting                                                                                                            | Yes, source and docs                |
| `npm run eslint:lint`                                   | Lint                                                                                                                          | No                                  |
| `npm run eslint:fix`                                    | Lint and autofix                                                                                                              | Yes, source                         |
| `npm run layout:check`                                  | One principal export per source file                                                                                          | No                                  |
| `npm run format:check`                                  | `prettier:check`, `eslint:lint`, then `layout:check`                                                                          | No                                  |
| `npm run format:write`                                  | `prettier:write`, `eslint:fix`, then `layout:check`                                                                           | Yes, source and docs                |
| `npm run vitest`                                        | Vitest in watch mode                                                                                                          | No                                  |
| `npm run vitest:run`                                    | Tests once                                                                                                                    | No                                  |
| `npm run vitest:verbose`                                | Tests once, verbose reporter                                                                                                  | No                                  |
| `npm run vitest:coverage`                               | Tests plus a coverage report                                                                                                  | Yes, `coverage/`                    |
| `npm run commitlint`                                    | Check a commit message                                                                                                        | No                                  |
| `npm run lint-staged`                                   | Prettier and ESLint on staged files                                                                                           | Yes, staged files                   |
| `npm run clean:dist`, `clean:coverage`, `clean:modules` | Delete `dist/`, `coverage/` or `node_modules/`                                                                                | Yes, deletes it                     |
| `npm run clean:all`                                     | Delete all three                                                                                                              | Yes, deletes them                   |
| `npm run schema:build`                                  | Write `schema/vk.schema.json` from the zod schema (run `tsc:build` first)                                                     | Yes, `schema/`                      |
| `npm run docker:ci:linux`                               | Run every CI step on Linux in a throwaway Docker container, against the last commit (`--dry-run`)                             | No                                  |
| `npm run docker:try -- "machine install gh --yes"`      | Try real `vk` commands as root in a throwaway Linux container                                                                 | No                                  |
| `npm run gh:project:init`                               | Build or repair the itsaorg board from `.github/project.json`, with its views (`--dry-run`, `--yes`)                          | Yes, GitHub Project                 |
| `npm run gh:project:sync`                               | Link the org repos to the board, add their issues and pull requests, and move cards (`--dry-run`, `--yes`)                    | Yes, GitHub Project                 |

`docs/` holds the guides I write by hand. No script rewrites it.

## 🛠️ vk commands

Git, Git Flow, GitHub, npm and changesets go through `vk`. Every command that changes something has `--dry-run`, and `--yes --json` for scripts and agents. The [vk guide](https://github.com/itsaorg/vishwakarma/blob/main/docs/USAGE.md) has them all.

| Command                                                          | What it does                                                                                          |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `vk doctor`                                                      | Checks this machine and repo, with a fix for each problem                                             |
| `vk gf:feature:start`, `publish`, `finish`                       | A feature branch from start to cleanup. `bugfix`, `hotfix`, `release` and `support` work the same way |
| `vk gf:release:backmerge`                                        | Brings `main` back into `develop` with a pull request                                                 |
| `vk git:commit --all --file <file>`                              | Commits through the hooks                                                                             |
| `vk git:pull`, `git:switch`, `git:sync:base`                     | Moves a branch forward, switches, or merges `develop` into your branch                                |
| `vk git:tag:version --push`                                      | Tags the version in `package.json` on `main`                                                          |
| `vk changeset:add`, `changeset:status`, `changeset:version`      | Writes, lists and applies changesets                                                                  |
| `vk changeset:notes v1.2.0`                                      | Prints the changelog text of one version                                                              |
| `vk gh:issue:create`, `gh:comment:create`, `gh:milestone:ensure` | Issues, comments and milestones                                                                       |
| `vk gh:pr:checks`, `gh:pr:edit`, `gh:pr:assign`                  | Shows and edits a pull request                                                                        |
| `vk gh:pr:review:merge <n> --body-file <file>`                   | Reviews a green pull request, merges it and finishes its branch                                       |
| `vk gh:pr:dependabot`                                            | Lists, merges or closes the pull requests of Dependabot                                               |
| `vk gh:run:watch`, `gh:run:logs`, `gh:run:rerun`                 | Workflow runs                                                                                         |
| `vk gh:release:status v1.2.0`                                    | The workflow run and GitHub Release of a tag                                                          |
| `vk gh:label:sync`                                               | Creates and updates the labels in `.github/labels.json`                                               |
| `vk npm:deps:add`, `remove`, `update`, `outdated`                | Dependencies                                                                                          |
| `vk npm:pack:smoke`                                              | Checks the files of the package without publishing it                                                 |
| `vk npm:publish:local`, `npm:trust`, `npm:release`               | Reserves the name, sets up Trusted Publishing, and publishes                                          |

Do not run `npm:publish:local`, `npm:trust` or `npm:release` unless a maintainer asked you to. Trusted Publishing is bound to `.github/workflows/release.yml`. A fix for an old line gets a tag such as `line-v1`, so `latest` stays on the highest version.

Hooks and GitHub Actions use the same commands. CI does not publish.

## 📁 Config and scripts

```text
.vishwakarma/vk.json   The config of vk: tasks, hooks and runtimes
scripts/lib/           Shared helpers of the scripts below
scripts/clean.mjs      clean:dist, clean:coverage and clean:modules
scripts/layout/        layout:check
scripts/schema/        schema:build
scripts/docker/        docker:ci:linux and docker:try
scripts/gh/            gh:project:init and gh:project:sync
```

`scripts/` holds only what `vk` does not have. Nothing in it goes to npm. `vk config validate` checks the config, and `vk run` lists its tasks. To change what `check` or a hook runs, edit `tasks` or `hooks` in it.

## 🐶 Prepare lifecycle

`npm run prepare` also runs by itself after `npm clean-install` and `npm install`:

1. `husky` installs the hooks in `.husky/`.
2. `npm run tsc:build` builds `vk` into `dist/`, because the hooks use it.
3. `vk git:setup` sets the local `commit.template`.

It never signs in to anything and changes nothing on GitHub or npm.

## 🚀 Setup (after clone)

`npm run setup` runs `npm clean-install`, which also builds `vk` and installs the hooks. When a tool is missing, `vk doctor` says how to fix it.

## 💬 Commit messages

Commitlint uses Conventional Commits (`configs/commitlint.config.js` extends `@commitlint/config-conventional`).

Subject types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

```text
docs(github): expand the security policy

Explain private vulnerability reporting in numbered steps.
Keep each body line at 100 characters or fewer.
```

Rules that reject a commit:

- The subject must match `type(scope): subject` or `type: subject`.
- Each **body** line must be **100 characters or fewer**. Wrap the body yourself. Commitlint does not wrap it for you.

`prepare` sets local `commit.template` to `.github/COMMIT_TEMPLATE/commit.txt`. Confirm with:

```bash
git config --local --get commit.template
```

The command should print `.github/COMMIT_TEMPLATE/commit.txt`. Lines in that file that start with `#` are comments. Git removes them when you save the message.

## 🪝 Husky hooks

Hooks install through `prepare`. `vk` runs the commands under `hooks` in `.vishwakarma/vk.json`.

| Hook         | What it runs                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| `pre-commit` | Refuses a commit on `main` or `develop`, then `lint-staged` and `check`                                |
| `commit-msg` | `commitlint` on the message                                                                            |
| `pre-push`   | Refuses a push to `main` or `develop`, then `check`, unless it passed for the same files at the commit |

Skip every hook for a single command:

```bash
HUSKY=0 git commit -m "docs: note a local exception"
```

```bash
HUSKY=0 git push
```

Use that only when a maintainer agrees. Do not edit files under `.husky/_/`. Those files belong to the Husky package. Do not `source` `.husky/_/husky.sh`.

## 🐛 Open an issue

Blank issues are off (`.github/ISSUE_TEMPLATE/config.yml`). GitHub only offers the templates.

| Kind            | YAML form (website chooser) |
| --------------- | --------------------------- |
| Defect          | `bug_report.yml`            |
| Contract change | `feature_request.yml`       |
| Tooling or docs | `chore_docs.yml`            |

The YAML form is the interactive page. On submit, GitHub turns each field label into a Markdown heading. This template uses forms only (no Markdown twin cards).

Security and conduct reports do not use these templates. Use `.github/SECURITY.md`.

## 🏷️ Labels

The template applies the type label. Do not also invent a label name.

1. Bug report: the YAML form applies `✨ type:bug`. Every form also applies `📥 Needs Triage`, which a maintainer removes after triage.
2. Feature request: the YAML form applies `✨ type:feature`.
3. Chore or docs: the YAML form applies `✨ type:chore`. Add `✨ type:docs` by hand when the change is docs and not tooling.
4. Security hardening: the YAML form applies `✨ type:chore`, `🛡️ area:security` and `🔥 priority:high`, for hardening that is safe to discuss in public.
5. Do not open a public issue for a vulnerability or a conduct report, and do not add a security label. Use `.github/SECURITY.md`.
6. Maintainers apply Status, Priority, and Git Flow labels. Contributors do not need to set those.
7. `good first issue` and `help wanted` are the exact names GitHub's Contribute and help-wanted views read (no emoji prefix). Dependabot applies `🔗 Dependencies`, opens branches under `dependabot/`, and targets **`develop`** (never `main`) so bumps follow Git Flow into a normal release. The `target-branch: "develop"` setting must live on **`main`** (Dependabot reads the default branch only); change it on `develop` first, then promote via **`release/*` → `main`** (or hotfix)—never a `develop` → `main` sync.

The full set lives in `.github/labels.json`. `vk gh:label:sync` creates and updates those labels, and keeps labels that are not in the file.

## 🔀 Open a pull request

Add a changeset (`vk changeset:add`), then run the matching **publish** command, for example `vk gf:feature:publish --title "✨ FR: Add login" --body-file .git/pr-body.md`. It pushes the branch and opens the pull request, which closes the issue of the branch. A change to docs or chores only can go without a changeset: `--allow-no-changeset`. Fill these sections:

1. **Summary.** Why the change is needed (required; HTML comments alone do not count).
2. **Linked issues.** Keep `Closes #123`. GitHub closes issues only from the default branch, so `finish` closes the issue of a change that goes into `develop`.
3. **Test plan.** Commands you ran. Code changes should include `npm run check`.
4. **Checklist.** Conventional Commits, public contract notes, and docs.

Wait for the `ci` workflow. [Where the checks run](#-required-check) says what it runs. After the merge, run the matching **finish** command. Full procedures for each Git Flow type are in [HOW-TO.md](HOW-TO.md).

## ✅ Required check

The commit is the gate. The `pre-commit` hook runs this, so the tests run on your computer before GitHub sees the change:

```bash
npm run check
```

That command typechecks, checks formatting, lints, checks layout, runs every test once with coverage, then rebuilds `dist/`. A push does not repeat it: `vk` remembers that it passed for exactly these files. A push does repeat it after `git commit --no-verify`, a rebase or a merge.

| Where                                       | What runs                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| Your commit                                 | `npm run check`: everything                                                 |
| Your push                                   | The same, only when a commit was not checked yet                            |
| Pull request into `develop`                 | On Linux: `check:fast`, the build, and the tests of the changed files       |
| Pull request from a fork or from Dependabot | `npm run check` on Linux, and every test on Windows                         |
| Release or hotfix, a pull request to `main` | `npm run check` on Linux, every test on Windows, and on a Mac for a release |
| Tag                                         | `npm run check` once more, right before the publish                         |

For coverage alone:

```bash
npm run vitest:coverage
```

## 📘 How-to FAQ

Step-by-step, command-by-command guides (clone, issues, Git Flow finish via pull request) are in [HOW-TO.md](HOW-TO.md).
