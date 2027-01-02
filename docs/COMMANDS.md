# 📚 Every vk command

<!-- Written by `npm run docs:build`. Change the command or USAGE.md instead. -->

New here? Start with the [step-by-step guide](GUIDE.md). [USAGE.md](USAGE.md) explains each topic. Every command also takes `--yes`, `--json`, `--dry-run`, `--verbose`, `--quiet` and `--help`.

| Command | What it does |
| --- | --- |
| [`vk info`](#vk-info) | Show the repo, its config and its GitHub mode |
| [`vk doctor`](#vk-doctor) | Check this machine and repo, with a fix for each problem |
| [`vk commands`](#vk-commands) | List every command. With --json also its arguments and options, for programs |
| [`vk machine install`](#vk-machine-install) | Install the tools that are missing |
| [`vk machine update`](#vk-machine-update) | Update installed tools |
| [`vk machine uninstall`](#vk-machine-uninstall) | Remove tools and apps with the package manager that installed them |
| [`vk machine list`](#vk-machine-list) | List every tool and app that vk can install, with its version and its update |
| [`vk machine profile`](#vk-machine-profile) | Show the CPU, RAM, GPUs, free disk space and the size of local models that fit |
| [`vk machine load`](#vk-machine-load) | Show the current CPU, memory and graphics card load |
| [`vk machine ssh`](#vk-machine-ssh) | Create an SSH key, sign commits with it and add it to GitHub |
| [`vk machine signin`](#vk-machine-signin) | Sign in to the installed tools. Exits with 2 while one is not signed in |
| [`vk config init`](#vk-config-init) | Write a first .vishwakarma/vk.json |
| [`vk config migrate`](#vk-config-migrate) | Move the config of vk 0.2 to .vishwakarma/vk.json |
| [`vk config validate`](#vk-config-validate) | Check the config of this repo |
| [`vk config schema`](#vk-config-schema) | Print the JSON Schema of vk.json |
| [`vk alias remove`](#vk-alias-remove) | Remove the devenv command vk 0.2 could add |
| [`vk guide on`](#vk-guide-on) | Guide Bash, Zsh, PowerShell and Claude Code on this machine |
| [`vk guide off`](#vk-guide-off) | Take the guide out of every file again |
| [`vk guide status`](#vk-guide-status) | Show where the guide is on |
| [`vk vcs clone`](#vk-vcs-clone) | Clone a repo, and set up its branches and hooks |
| [`vk setup`](#vk-setup) | Run the setup task of this repo |
| [`vk check`](#vk-check) | Run the check task of this repo |
| [`vk build`](#vk-build) | Run the build task of this repo |
| [`vk test`](#vk-test) | Run the test task of this repo |
| [`vk dev`](#vk-dev) | Run the dev task of this repo |
| [`vk run`](#vk-run) | Run any task of this repo |
| [`vk clean`](#vk-clean) | Delete build output that Git ignores |
| [`vk git:setup`](#vk-gitsetup) | Use the commit template of this repo |
| [`vk git:commit`](#vk-gitcommit) | Commit, with the hooks of this repo |
| [`vk git:pull`](#vk-gitpull) | Move this branch forward to origin, without a merge |
| [`vk git:switch`](#vk-gitswitch) | Switch to a local branch |
| [`vk git:sync:base`](#vk-gitsyncbase) | Merge the base branch from origin into this branch |
| [`vk git:upstream:set`](#vk-gitupstreamset) | Let a local branch follow the one on origin |
| [`vk git:tag:version`](#vk-gittagversion) | Tag the version in package.json |
| [`vk git:tag:verify`](#vk-gittagverify) | Check that a tag matches the version in package.json |
| [`vk hook install`](#vk-hook-install) | Write the hooks that guard main and develop and run the hooks in vk.json |
| [`vk hook run`](#vk-hook-run) | Run one hook, as Git does |
| [`vk gf:feature:start`](#vk-gffeaturestart) | Start a feature branch |
| [`vk gf:feature:publish`](#vk-gffeaturepublish) | Push a feature branch and open its pull request |
| [`vk gf:feature:finish`](#vk-gffeaturefinish) | Clean up a merged feature branch, or merge it when there is no GitHub |
| [`vk gf:bugfix:start`](#vk-gfbugfixstart) | Start a bugfix branch |
| [`vk gf:bugfix:publish`](#vk-gfbugfixpublish) | Push a bugfix branch and open its pull request |
| [`vk gf:bugfix:finish`](#vk-gfbugfixfinish) | Clean up a merged bugfix branch, or merge it when there is no GitHub |
| [`vk gf:hotfix:start`](#vk-gfhotfixstart) | Start a hotfix branch |
| [`vk gf:hotfix:publish`](#vk-gfhotfixpublish) | Push a hotfix branch and open its pull request |
| [`vk gf:hotfix:finish`](#vk-gfhotfixfinish) | Clean up a merged hotfix branch, or merge it when there is no GitHub |
| [`vk gf:release:start`](#vk-gfreleasestart) | Start a release branch |
| [`vk gf:release:publish`](#vk-gfreleasepublish) | Push a release branch and open its pull request |
| [`vk gf:release:finish`](#vk-gfreleasefinish) | Clean up a merged release branch, or merge it when there is no GitHub |
| [`vk gf:support:start`](#vk-gfsupportstart) | Start a support branch |
| [`vk gf:support:publish`](#vk-gfsupportpublish) | Push a support branch and open its pull request |
| [`vk gf:support:finish`](#vk-gfsupportfinish) | Clean up a merged support branch, or merge it when there is no GitHub |
| [`vk gf:release:backmerge`](#vk-gfreleasebackmerge) | Bring main back into develop with a pull request |
| [`vk gh:account:list`](#vk-ghaccountlist) | List the GitHub accounts that GitHub CLI is signed in to |
| [`vk gh:work:list`](#vk-ghworklist) | List organizations, projects, repos, open issues and open pull requests of an account |
| [`vk gh:codeowners`](#vk-ghcodeowners) | Write .github/CODEOWNERS from vk.json |
| [`vk gh:project:init`](#vk-ghprojectinit) | Create the board, or add what is missing |
| [`vk gh:project:inspect`](#vk-ghprojectinspect) | Show the board and what it misses |
| [`vk gh:label:sync`](#vk-ghlabelsync) | Create and update the labels in .github/labels.json |
| [`vk gh:issue:list`](#vk-ghissuelist) | List the open cards of every repo on the board |
| [`vk gh:issue:view`](#vk-ghissueview) | Show one card, with its text and who claimed it |
| [`vk gh:issue:claim`](#vk-ghissueclaim) | Claim a card that is ready. Exits with 2 when somebody was first |
| [`vk gh:issue:renew`](#vk-ghissuerenew) | Keep a claim with a lease. Exits with 2 when the claim no longer counts |
| [`vk gh:issue:move`](#vk-ghissuemove) | Move a card on the board |
| [`vk gh:org:audit`](#vk-ghorgaudit) | Show how the branches of each repo are guarded |
| [`vk gh:org:ruleset`](#vk-ghorgruleset) | Guard main and develop of this repo, in the way its GitHub plan allows |
| [`vk gh:pr:list`](#vk-ghprlist) | List the open pull requests, with their checks, review and conflicts |
| [`vk gh:pr:checks`](#vk-ghprchecks) | Show the checks of a pull request. Exits with 1 when one failed |
| [`vk gh:pr:edit`](#vk-ghpredit) | Change the title or the text of a pull request |
| [`vk gh:pr:assign`](#vk-ghprassign) | Assign people to a pull request or an issue |
| [`vk gh:pr:review:merge`](#vk-ghprreviewmerge) | Review a green pull request, merge it and finish its branch |
| [`vk gh:pr:dependabot list`](#vk-ghprdependabot-list) | List the open ones, with their checks |
| [`vk gh:pr:dependabot merge`](#vk-ghprdependabot-merge) | Bring one up to date, wait for its checks and merge it |
| [`vk gh:pr:dependabot close`](#vk-ghprdependabot-close) | Say why, then close it and delete its branch |
| [`vk gh:run:watch`](#vk-ghrunwatch) | Wait for a workflow run. Exits with 1 when it failed |
| [`vk gh:run:logs`](#vk-ghrunlogs) | Show the logs of a workflow run |
| [`vk gh:run:rerun`](#vk-ghrunrerun) | Run the failed jobs of a workflow run again |
| [`vk gh:release:status`](#vk-ghreleasestatus) | Show the workflow run, the GitHub Release and the image of a tag |
| [`vk gh:issue:create`](#vk-ghissuecreate) | Create an issue, and suggest the name of its branch |
| [`vk gh:issue:seed`](#vk-ghissueseed) | Create issues from files, and put them on the board |
| [`vk gh:comment:create`](#vk-ghcommentcreate) | Comment on an issue or a pull request |
| [`vk gh:milestone:ensure`](#vk-ghmilestoneensure) | Create a milestone when it is missing |
| [`vk gh:repo:create`](#vk-ghrepocreate) | Create the repo on GitHub and push main and develop |
| [`vk gh:repo:visibility`](#vk-ghrepovisibility) | Make this repo public or private |
| [`vk npm:deps:add`](#vk-npmdepsadd) | Add dependencies |
| [`vk npm:deps:remove`](#vk-npmdepsremove) | Remove dependencies |
| [`vk npm:deps:update`](#vk-npmdepsupdate) | Update dependencies inside their major version |
| [`vk npm:deps:outdated`](#vk-npmdepsoutdated) | List the dependencies that are behind |
| [`vk npm:list-published-versions`](#vk-npmlist-published-versions) | List the versions on npm |
| [`vk npm:resolve-publish-dist-tag`](#vk-npmresolve-publish-dist-tag) | Show which npm tag a version would get |
| [`vk npm:pack:smoke`](#vk-npmpacksmoke) | Check the files of the package, without publishing it |
| [`vk npm:publish:worker`](#vk-npmpublishworker) | Publish the version in package.json, if npm does not have it |
| [`vk npm:release`](#vk-npmrelease) | Run the build task, then publish. For a release workflow |
| [`vk npm:publish:local`](#vk-npmpublishlocal) | Reserve the name on npm with an empty version 0.0.0 |
| [`vk npm:deprecate:reservation`](#vk-npmdeprecatereservation) | Mark the placeholder versions on npm as deprecated |
| [`vk npm:trust`](#vk-npmtrust) | Let a GitHub workflow publish this package without a token |
| [`vk changeset:add`](#vk-changesetadd) | Write a prettified changeset. Without options, it asks |
| [`vk changeset:status`](#vk-changesetstatus) | Show the changesets and the version they lead to |
| [`vk changeset:version`](#vk-changesetversion) | Turn the changesets into a version, on a release or hotfix branch |
| [`vk changeset:notes`](#vk-changesetnotes) | Print the changelog text of one version, for its GitHub Release page |
| [`vk deploy:init`](#vk-deployinit) | Write a deployment target from the provider config in this repo |
| [`vk deploy:list`](#vk-deploylist) | Show deployment targets, apps and their versions |
| [`vk deploy:logs`](#vk-deploylogs) | Show recent logs of a deployment target |
| [`vk deploy:preview`](#vk-deploypreview) | Put this branch on a test address |
| [`vk deploy:run`](#vk-deployrun) | Deploy an environment. Production asks a person in a terminal each time |
| [`vk deploy:rollback`](#vk-deployrollback) | Go back to an earlier version. Data is not undone |
| [`vk deploy:secret list`](#vk-deploysecret-list) | Show the names of the secrets, never a value |
| [`vk deploy:secret set`](#vk-deploysecret-set) | Set a secret. The program of the provider asks for the value |

## Basics

### vk info

Show the repo, its config and its GitHub mode.

👀 Only looks

```text
vk info [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk info --json
```

### vk doctor

Check this machine and repo, with a fix for each problem.

👀 Only looks

```text
vk doctor
```

```bash
vk doctor
vk doctor --json
```

### vk commands

List every command. With --json also its arguments and options, for programs.

👀 Only looks

```text
vk commands
```

```bash
vk commands
vk commands --json
```

### vk setup

Run the setup task of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk setup
```

```bash
vk setup
```

### vk check

Run the check task of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk check
```

```bash
vk check --json
```

### vk build

Run the build task of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk build
```

```bash
vk build --dry-run
```

### vk test

Run the test task of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk test
```

```bash
vk test
```

### vk dev

Run the dev task of this repo.

⌨️ Needs a person in a terminal

```text
vk dev
```

```bash
vk dev
```

### vk run

Run any task of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk run [task] [args...]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `task` | No | A name from tasks in vk.json. Without it: list them |
| `args` | No | Arguments for the last command, after --. Can be several |

```bash
vk run
vk run db:seed --dry-run
vk run db:seed -- --file demo.sql
```

### vk clean

Delete build output that Git ignores.

✏️ Changes something. Try it with `--dry-run` first

```text
vk clean <paths...>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `paths` | Yes | Required. Can be several |

```bash
vk clean dist coverage
vk clean dist --dry-run --json
```

## machine

### vk machine install

Install the tools that are missing.

✏️ Changes something. Try it with `--dry-run` first

```text
vk machine install [tools...] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tools` | No | Tool ids. Without any: the base set and the tools in vk.json. Can be several |
| `--profile <name>` | No | base, or full for every tool of a developer. Without it: `base` |

```bash
vk machine install
vk machine install --dry-run
vk machine install rust docker-desktop --yes --json
vk machine install --profile full --dry-run
vk machine install vlc spotify --dry-run
```

### vk machine update

Update installed tools.

✏️ Changes something. Try it with `--dry-run` first

```text
vk machine update [tools...] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tools` | No | Tool ids. Without any: the base set and the tools in vk.json. Can be several |
| `--profile <name>` | No | base, or full for every tool of a developer. Without it: `base` |

```bash
vk machine update
vk machine update gh --yes --json
```

### vk machine uninstall

Remove tools and apps with the package manager that installed them.

✏️ Changes something. Try it with `--dry-run` first

```text
vk machine uninstall <tools...>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tools` | Yes | Tool ids, as vk machine list shows them. Can be several |

```bash
vk machine uninstall vlc --dry-run
vk machine uninstall vlc spotify
vk machine uninstall vlc --yes --json
```

### vk machine list

List every tool and app that vk can install, with its version and its update.

👀 Only looks

```text
vk machine list [tools...] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tools` | No | Tool ids. Without any: everything that vk can install. Can be several |
| `--kind <kind>` | No | tool, app or all. Without it: `all` |
| `--installed` | No | Only what is installed |
| `--updates` | No | Only what has a newer version |

```bash
vk machine list
vk machine list --kind app
vk machine list --installed
vk machine list --updates --json
vk machine list git vlc
```

### vk machine profile

Show the CPU, RAM, GPUs, free disk space and the size of local models that fit.

👀 Only looks

```text
vk machine profile
```

```bash
vk machine profile
vk machine profile --json
```

### vk machine load

Show the current CPU, memory and graphics card load.

👀 Only looks

```text
vk machine load
```

```bash
vk machine load
vk machine load --json
```

### vk machine ssh

Create an SSH key, sign commits with it and add it to GitHub.

⌨️ Needs a person in a terminal

```text
vk machine ssh [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--name <name>` | No | Your name for commits |
| `--email <email>` | No | Your email for commits |

```bash
vk machine ssh
vk machine ssh --dry-run
vk machine ssh --name "Ada Lovelace" --email ada@example.com --yes --json
```

### vk machine signin

Sign in to the installed tools. Exits with 2 while one is not signed in.

⌨️ Needs a person in a terminal

```text
vk machine signin [tools...] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tools` | No | gh, wrangler, doctl, claude-cli, agy-cli or grok-build. Without any: all of them. Can be several |
| `--check` | No | Only show which tools are signed in |

```bash
vk machine signin
vk machine signin claude-cli
vk machine signin --check --json
```

## config

### vk config init

Write a first .vishwakarma/vk.json.

✏️ Changes something. Try it with `--dry-run` first

```text
vk config init
```

```bash
vk config init
vk config init --dry-run
```

### vk config migrate

Move the config of vk 0.2 to .vishwakarma/vk.json.

✏️ Changes something. Try it with `--dry-run` first

```text
vk config migrate
```

```bash
vk config migrate --dry-run
vk config migrate --yes
```

### vk config validate

Check the config of this repo.

👀 Only looks

```text
vk config validate
```

```bash
vk config validate --json
```

### vk config schema

Print the JSON Schema of vk.json.

👀 Only looks

```text
vk config schema
```

```bash
vk config schema
```

## alias

### vk alias remove

Remove the devenv command vk 0.2 could add.

✏️ Changes something. Try it with `--dry-run` first

```text
vk alias remove
```

```bash
vk alias remove --dry-run
vk alias remove --yes
```

## guide

### vk guide on

Guide Bash, Zsh, PowerShell and Claude Code on this machine.

✏️ Changes something. Try it with `--dry-run` first

```text
vk guide on
```

```bash
vk guide on
```

### vk guide off

Take the guide out of every file again.

✏️ Changes something. Try it with `--dry-run` first

```text
vk guide off
```

```bash
vk guide off
```

### vk guide status

Show where the guide is on.

👀 Only looks

```text
vk guide status
```

```bash
vk guide status
```

## vcs

### vk vcs clone

Clone a repo, and set up its branches and hooks.

✏️ Changes something. Try it with `--dry-run` first

```text
vk vcs clone <repo> [folder] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `repo` | Yes | A name on GitHub such as acme/app, or an address |
| `folder` | No | Without it: the name of the repo |
| `--branch <branch>` | No | Start on this branch. Without it: develop, when there is one |

```bash
vk vcs clone acme/app
vk vcs clone acme/app my-folder --branch main
vk vcs clone https://gitlab.com/acme/app.git --dry-run
```

## git

### vk git:setup

Use the commit template of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:setup
```

```bash
vk git:setup
```

### vk git:commit

Commit, with the hooks of this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:commit [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `-a, --all` | No | Stage every change first |
| `-m, --message <text>` | No | The commit message |
| `-F, --file <file>` | No | File with the commit message |

```bash
vk git:commit --all --message "feat: add login"
vk git:commit --file message.txt --dry-run
```

### vk git:pull

Move this branch forward to origin, without a merge.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:pull
```

```bash
vk git:pull
```

### vk git:switch

Switch to a local branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:switch <branch>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `branch` | Yes | Required |

```bash
vk git:switch feature/login
```

### vk git:sync:base

Merge the base branch from origin into this branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:sync:base [base]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `base` | No | develop when left out |

```bash
vk git:sync:base
```

### vk git:upstream:set

Let a local branch follow the one on origin.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:upstream:set [branch]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `branch` | No | The checked-out branch when left out |

```bash
vk git:upstream:set develop
```

### vk git:tag:version

Tag the version in package.json.

✏️ Changes something. Try it with `--dry-run` first

```text
vk git:tag:version [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--push` | No | Push the tag, which usually starts a release |
| `--any-branch` | No | Also tag outside main |

```bash
vk git:tag:version --dry-run
vk git:tag:version --push --yes
```

### vk git:tag:verify

Check that a tag matches the version in package.json.

👀 Only looks

```text
vk git:tag:verify [tag]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tag` | No | GITHUB_REF_NAME when left out |

```bash
vk git:tag:verify v1.2.0
```

## hook

### vk hook install

Write the hooks that guard main and develop and run the hooks in vk.json.

✏️ Changes something. Try it with `--dry-run` first

```text
vk hook install
```

```bash
vk hook install
vk hook install --dry-run
vk hook install --yes --json
```

### vk hook run

Run one hook, as Git does.

✏️ Changes something. Try it with `--dry-run` first

```text
vk hook run <name> [file]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | Yes | pre-commit, commit-msg or pre-push |
| `file` | No | The file with the commit message, for commit-msg |

```bash
vk hook run pre-commit
vk hook run commit-msg .git/COMMIT_EDITMSG
```

## gf

### vk gf:feature:start

Start a feature branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:feature:start <name> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | Yes | Required |
| `--worktree` | No | Use a new folder outside the repo |
| `--issue <number>` | No | The issue. Without it: the number at the start of the name |
| `--no-issue` | No | Start without an issue |

```bash
vk gf:feature:start login
vk gf:feature:start login --worktree --json
vk gf:feature:start 12-add-login
vk gf:feature:start add-login --issue 12
```

### vk gf:feature:publish

Push a feature branch and open its pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:feature:publish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--title <title>` | No | Title of the pull request |
| `--body-file <file>` | No | File with the text of the pull request |
| `--draft` | No | Open it as a draft |
| `--label <label>` | No | Add a label. Can be repeated |
| `--assignee <login>` | No | Assign somebody. Can be repeated |
| `--allow-no-changeset` | No | Publish a change without a changeset |

```bash
vk gf:feature:publish --title "feat: add login" --body-file body.md
vk gf:feature:publish --draft --dry-run
vk gf:feature:publish --label "good first issue" --assignee octocat
```

### vk gf:feature:finish

Clean up a merged feature branch, or merge it when there is no GitHub.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:feature:finish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--merge` | No | Merge the pull request first, when it is green and approved |
| `--allow-unapproved` | No | With --merge: go on without an approving review |
| `--allow-no-checks` | No | With --merge: go on when there are no checks |
| `--admin` | No | With --merge: use admin rights to pass the branch rules |

```bash
vk gf:feature:finish --dry-run
vk gf:feature:finish login --yes --json
vk gf:feature:finish --merge --allow-unapproved --yes
```

### vk gf:bugfix:start

Start a bugfix branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:bugfix:start <name> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | Yes | Required |
| `--worktree` | No | Use a new folder outside the repo |
| `--issue <number>` | No | The issue. Without it: the number at the start of the name |
| `--no-issue` | No | Start without an issue |

### vk gf:bugfix:publish

Push a bugfix branch and open its pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:bugfix:publish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--title <title>` | No | Title of the pull request |
| `--body-file <file>` | No | File with the text of the pull request |
| `--draft` | No | Open it as a draft |
| `--label <label>` | No | Add a label. Can be repeated |
| `--assignee <login>` | No | Assign somebody. Can be repeated |
| `--allow-no-changeset` | No | Publish a change without a changeset |

### vk gf:bugfix:finish

Clean up a merged bugfix branch, or merge it when there is no GitHub.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:bugfix:finish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--merge` | No | Merge the pull request first, when it is green and approved |
| `--allow-unapproved` | No | With --merge: go on without an approving review |
| `--allow-no-checks` | No | With --merge: go on when there are no checks |
| `--admin` | No | With --merge: use admin rights to pass the branch rules |

### vk gf:hotfix:start

Start a hotfix branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:hotfix:start <version> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `version` | Yes | Required |
| `--worktree` | No | Use a new folder outside the repo |
| `--issue <number>` | No | The issue. Without it: the number at the start of the name |
| `--no-issue` | No | Start without an issue |

### vk gf:hotfix:publish

Push a hotfix branch and open its pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:hotfix:publish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--title <title>` | No | Title of the pull request |
| `--body-file <file>` | No | File with the text of the pull request |
| `--draft` | No | Open it as a draft |
| `--label <label>` | No | Add a label. Can be repeated |
| `--assignee <login>` | No | Assign somebody. Can be repeated |
| `--allow-no-changeset` | No | Publish a change without a changeset |

### vk gf:hotfix:finish

Clean up a merged hotfix branch, or merge it when there is no GitHub.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:hotfix:finish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--merge` | No | Merge the pull request first, when it is green and approved |
| `--allow-unapproved` | No | With --merge: go on without an approving review |
| `--allow-no-checks` | No | With --merge: go on when there are no checks |
| `--admin` | No | With --merge: use admin rights to pass the branch rules |

### vk gf:release:start

Start a release branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:release:start <version> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `version` | Yes | Required |
| `--worktree` | No | Use a new folder outside the repo |
| `--issue <number>` | No | The issue. Without it: the number at the start of the name |
| `--no-issue` | No | Start without an issue |
| `--allow-outdated` | No | Start although dependencies are behind |

```bash
vk gf:release:start 1.2.0
```

### vk gf:release:publish

Push a release branch and open its pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:release:publish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--title <title>` | No | Title of the pull request |
| `--body-file <file>` | No | File with the text of the pull request |
| `--draft` | No | Open it as a draft |
| `--label <label>` | No | Add a label. Can be repeated |
| `--assignee <login>` | No | Assign somebody. Can be repeated |
| `--allow-no-changeset` | No | Publish a change without a changeset |

```bash
vk gf:release:publish
```

### vk gf:release:finish

Clean up a merged release branch, or merge it when there is no GitHub.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:release:finish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--merge` | No | Merge the pull request first, when it is green and approved |
| `--allow-unapproved` | No | With --merge: go on without an approving review |
| `--allow-no-checks` | No | With --merge: go on when there are no checks |
| `--admin` | No | With --merge: use admin rights to pass the branch rules |

```bash
vk gf:release:finish --yes
```

### vk gf:support:start

Start a support branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:support:start <name> <from> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | Yes | Required |
| `from` | Yes | The tag or commit to support, for example v1.2.0 |
| `--worktree` | No | Use a new folder outside the repo |
| `--issue <number>` | No | The issue. Without it: the number at the start of the name |
| `--no-issue` | No | Start without an issue |

```bash
vk gf:support:start 1.x v1.2.0
```

### vk gf:support:publish

Push a support branch and open its pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:support:publish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--title <title>` | No | Title of the pull request |
| `--body-file <file>` | No | File with the text of the pull request |
| `--draft` | No | Open it as a draft |
| `--label <label>` | No | Add a label. Can be repeated |
| `--assignee <login>` | No | Assign somebody. Can be repeated |
| `--allow-no-changeset` | No | Publish a change without a changeset |
| `--base <branch>` | No | Where the pull request goes. Without it: main |

```bash
vk gf:support:publish --base main --allow-no-changeset
```

### vk gf:support:finish

Clean up a merged support branch, or merge it when there is no GitHub.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:support:finish [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | The checked-out branch when left out |
| `--merge` | No | Merge the pull request first, when it is green and approved |
| `--allow-unapproved` | No | With --merge: go on without an approving review |
| `--allow-no-checks` | No | With --merge: go on when there are no checks |
| `--admin` | No | With --merge: use admin rights to pass the branch rules |
| `--base <branch>` | No | Where the pull request went. Without it: main |

```bash
vk gf:support:finish --dry-run
```

### vk gf:release:backmerge

Bring main back into develop with a pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gf:release:backmerge [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--no-merge` | No | Only open the pull request |
| `--admin` | No | Use admin rights to pass the branch rules |

```bash
vk gf:release:backmerge --dry-run
vk gf:release:backmerge --yes
```

## gh

### vk gh:account:list

List the GitHub accounts that GitHub CLI is signed in to.

👀 Only looks

```text
vk gh:account:list [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--organizations` | No | Also list the names of their organizations, and nothing else of them |

```bash
vk gh:account:list
vk gh:account:list --organizations --json
```

### vk gh:work:list

List organizations, projects, repos, open issues and open pull requests of an account.

👀 Only looks

```text
vk gh:work:list [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--ignore <owner>` | No | Leave out an organization or a repo (owner or owner/repo). Can be repeated |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:work:list
vk gh:work:list --account work --ignore secret-org --ignore acme/sandbox --json
```

### vk gh:codeowners

Write .github/CODEOWNERS from vk.json.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:codeowners
```

```bash
vk gh:codeowners --dry-run
```

### vk gh:project:init

Create the board, or add what is missing.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:project:init [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--owner <login>` | No | User or organization that owns the board |

```bash
vk gh:project:init --dry-run
vk gh:project:init --yes --json
```

### vk gh:project:inspect

Show the board and what it misses.

👀 Only looks

```text
vk gh:project:inspect [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--owner <login>` | No | User or organization that owns the board |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:project:inspect
```

### vk gh:label:sync

Create and update the labels in .github/labels.json.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:label:sync [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--migrate` | No | Move issues from the old labels, then remove those |

```bash
vk gh:label:sync --dry-run
vk gh:label:sync --migrate --yes --json
```

### vk gh:issue:list

List the open cards of every repo on the board.

👀 Only looks

```text
vk gh:issue:list [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--status <status>` | No | backlog, ready, in-progress, in-review, blocked or done |
| `--role <role>` | No | Only cards with this role, for example shilpi |
| `--agent <id>` | No | Only cards with this agent, for example claude |
| `--repo <name>` | No | Only cards of this repo |
| `--assignee <login>` | No | Only cards of this person. @me is you |
| `--if-changed <etag>` | No | The etag of an earlier list. Asks for the cards only if they changed |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:issue:list
vk gh:issue:list --status ready --role shilpi --json
vk gh:issue:list --status done --repo app
vk gh:issue:list --assignee @me
vk gh:issue:list --if-changed W1sib3Jnc --json
```

### vk gh:issue:view

Show one card, with its text and who claimed it.

👀 Only looks

```text
vk gh:issue:view <number> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--repo <name>` | No | Another repo of the same owner |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:issue:view 12
vk gh:issue:view 12 --repo app --json
```

### vk gh:issue:claim

Claim a card that is ready. Exits with 2 when somebody was first.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:issue:claim <number> --agent <id> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--agent <id>` | Yes | Who claims it, for example claude |
| `--role <role>` | No | The role, for example shilpi |
| `--lease <minutes>` | No | Let the claim end after this time, unless it is renewed |
| `--device <name>` | No | A name for this device. Everybody can read it |
| `--take-over` | No | Also claim a card in progress whose lease has ended |

```bash
vk gh:issue:claim 12 --agent claude --role shilpi --json
vk gh:issue:claim 12 --agent claude --lease 30 --json
vk gh:issue:claim 12 --agent agy --lease 30 --take-over
```

### vk gh:issue:renew

Keep a claim with a lease. Exits with 2 when the claim no longer counts.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:issue:renew <number> --claim <id>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--claim <id>` | Yes | The claim.id that gh:issue:claim gave |

```bash
vk gh:issue:renew 12 --claim 0b9d1c1e-7a52-4d0c-9f39-3f4f6a1f2b11
```

### vk gh:issue:move

Move a card on the board.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:issue:move <number> --status <status>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--status <status>` | Yes | backlog, ready, in-progress, in-review, blocked or done |

```bash
vk gh:issue:move 12 --status ready
vk gh:issue:move 12 --status in-review --dry-run
```

### vk gh:org:audit

Show how the branches of each repo are guarded.

👀 Only looks

```text
vk gh:org:audit [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:org:audit --json
```

### vk gh:org:ruleset

Guard main and develop of this repo, in the way its GitHub plan allows.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:org:ruleset
```

```bash
vk gh:org:ruleset --dry-run
vk gh:org:ruleset --yes
```

### vk gh:pr:list

List the open pull requests, with their checks, review and conflicts.

👀 Only looks

```text
vk gh:pr:list [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--assignee <login>` | No | Only the ones assigned to this person. @me is you |
| `--author <login>` | No | Only the ones this person opened |
| `--reviewer <login>` | No | Only the ones that wait for a review by this person |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:pr:list --assignee @me
```

### vk gh:pr:checks

Show the checks of a pull request. Exits with 1 when one failed.

👀 Only looks

```text
vk gh:pr:checks <number> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--watch` | No | Wait until the checks are done |
| `--minutes <n>` | No | Stop waiting after this many minutes. Without it: `30` |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:pr:checks 34 --watch
```

### vk gh:pr:edit

Change the title or the text of a pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:pr:edit <number> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--title <title>` | No | The new title |
| `--body-file <file>` | No | File with the text, in Markdown |

```bash
vk gh:pr:edit 34 --title "feat: add login" --body-file pr.md
```

### vk gh:pr:assign

Assign people to a pull request or an issue.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:pr:assign <number> <logins...>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `logins` | Yes | Required. Can be several |

```bash
vk gh:pr:assign 34 ana bo
```

### vk gh:pr:review:merge

Review a green pull request, merge it and finish its branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:pr:review:merge <number> --body-file <file> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--body-file <file>` | Yes | File with the review, in Markdown |
| `--no-merge` | No | Only post the review |
| `--allow-no-checks` | No | Go on when there are no checks |
| `--admin` | No | Use admin rights to pass the branch rules |

```bash
vk gh:pr:review:merge 34 --body-file review.md --dry-run
vk gh:pr:review:merge 34 --body-file review.md --yes
vk gh:pr:review:merge 34 --body-file review.md --no-merge
```

### vk gh:pr:dependabot list

List the open ones, with their checks.

👀 Only looks

```text
vk gh:pr:dependabot list [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:pr:dependabot list
```

### vk gh:pr:dependabot merge

Bring one up to date, wait for its checks and merge it.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:pr:dependabot merge <number> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--minutes <n>` | No | Stop waiting after this many minutes. Without it: `20` |
| `--admin` | No | Use admin rights to pass the branch rules |

```bash
vk gh:pr:dependabot merge 35 --yes
```

### vk gh:pr:dependabot close

Say why, then close it and delete its branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:pr:dependabot close <number> --comment-file <file>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--comment-file <file>` | Yes | File that says why, in Markdown |

```bash
vk gh:pr:dependabot close 36 --comment-file why.md
```

### vk gh:run:watch

Wait for a workflow run. Exits with 1 when it failed.

👀 Only looks

```text
vk gh:run:watch <run> [ref] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `run` | Yes | The id of a run, or a workflow file such as ci.yml |
| `ref` | No | With a workflow file: the branch or tag |
| `--minutes <n>` | No | Stop waiting after this many minutes. Without it: `60` |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:run:watch ci.yml develop
```

### vk gh:run:logs

Show the logs of a workflow run.

👀 Only looks

```text
vk gh:run:logs <run> [ref] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `run` | Yes | The id of a run, or a workflow file such as ci.yml |
| `ref` | No | With a workflow file: the branch or tag |
| `--all` | No | Show every step, not only the failed ones |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:run:logs ci.yml develop
vk gh:run:logs 123456 --all
```

### vk gh:run:rerun

Run the failed jobs of a workflow run again.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:run:rerun <run> [ref] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `run` | Yes | The id of a run, or a workflow file such as ci.yml |
| `ref` | No | With a workflow file: the branch or tag |
| `--all` | No | Run every job again, not only the failed ones |
| `--no-watch` | No | Do not wait for the result |
| `--minutes <n>` | No | Stop waiting after this many minutes. Without it: `60` |

```bash
vk gh:run:rerun 123456 --yes
```

### vk gh:release:status

Show the workflow run, the GitHub Release and the image of a tag.

👀 Only looks

```text
vk gh:release:status [tag] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `tag` | No | The version in package.json when left out |
| `--watch` | No | Wait for the workflow first |
| `--workflow <file>` | No | The workflow that releases. Without it: `release.yml` |
| `--minutes <n>` | No | Stop waiting after this many minutes. Without it: `20` |
| `--account <login>` | No | GitHub CLI account to use, without changing the active one |

```bash
vk gh:release:status v1.2.0 --watch
```

### vk gh:issue:create

Create an issue, and suggest the name of its branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:issue:create --title <title> --body-file <file> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--title <title>` | Yes | The title |
| `--body-file <file>` | Yes | File with the text, in Markdown |
| `--label <label>` | No | Add a label. Can be repeated |
| `--assignee <login>` | No | Assign somebody. Can be repeated |
| `--milestone <title>` | No | Add it to a milestone |

```bash
vk gh:issue:create --title "Add login" --body-file issue.md --label bug --milestone v1.1.0
```

### vk gh:issue:seed

Create issues from files, and put them on the board.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:issue:seed --dir <folder>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--dir <folder>` | Yes | Folder with one Markdown file for each issue |

```bash
vk gh:issue:seed --dir issues --dry-run
vk gh:issue:seed --dir issues --yes --json
```

### vk gh:comment:create

Comment on an issue or a pull request.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:comment:create <number> --body-file <file>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `number` | Yes | Required |
| `--body-file <file>` | Yes | File with the text, in Markdown |

```bash
vk gh:comment:create 12 --body-file comment.md
```

### vk gh:milestone:ensure

Create a milestone when it is missing.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:milestone:ensure <title> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `title` | Yes | Required |
| `--description <text>` | No | What it is about |
| `--due <date>` | No | The last day, for example 2027-01-31 |
| `--copy-from <repo>` | No | Take both from the same milestone in another repo of the owner |

```bash
vk gh:milestone:ensure v1.1.0 --due 2027-01-31
vk gh:milestone:ensure v1.1.0 --copy-from other-repo --yes
```

### vk gh:repo:create

Create the repo on GitHub and push main and develop.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:repo:create [name] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | No | owner/name. Without it: repository in package.json |
| `--public` | No | Everybody can read it |
| `--private` | No | Only people you add can read it |

```bash
vk gh:repo:create acme/app --private --dry-run
```

### vk gh:repo:visibility

Make this repo public or private.

✏️ Changes something. Try it with `--dry-run` first

```text
vk gh:repo:visibility [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--public` | No | Everybody can read it |
| `--private` | No | Only people you add can read it |

```bash
vk gh:repo:visibility --public --dry-run
```

## npm

### vk npm:deps:add

Add dependencies.

✏️ Changes something. Try it with `--dry-run` first

```text
vk npm:deps:add <packages...> [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `packages` | Yes | Such as zod or zod@^4. Can be several |
| `-D, --dev` | No | Only needed for development |

```bash
vk npm:deps:add zod
vk npm:deps:add vitest --dev
```

### vk npm:deps:remove

Remove dependencies.

✏️ Changes something. Try it with `--dry-run` first

```text
vk npm:deps:remove <packages...>
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `packages` | Yes | Required. Can be several |

```bash
vk npm:deps:remove zod
```

### vk npm:deps:update

Update dependencies inside their major version.

✏️ Changes something. Try it with `--dry-run` first

```text
vk npm:deps:update [packages...]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `packages` | No | All of them when left out. Can be several |

```bash
vk npm:deps:update
```

### vk npm:deps:outdated

List the dependencies that are behind.

👀 Only looks

```text
vk npm:deps:outdated [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--strict` | No | Exit with 1 for anything that dependabot.yml does not skip |

```bash
vk npm:deps:outdated --strict
```

### vk npm:list-published-versions

List the versions on npm.

👀 Only looks

```text
vk npm:list-published-versions [package]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `package` | No | This package when left out |

```bash
vk npm:list-published-versions
```

### vk npm:resolve-publish-dist-tag

Show which npm tag a version would get.

👀 Only looks

```text
vk npm:resolve-publish-dist-tag [version]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `version` | No | The version in package.json when left out |

```bash
vk npm:resolve-publish-dist-tag 1.0.1
```

### vk npm:pack:smoke

Check the files of the package, without publishing it.

👀 Only looks

```text
vk npm:pack:smoke
```

```bash
vk npm:pack:smoke
```

### vk npm:publish:worker

Publish the version in package.json, if npm does not have it.

✏️ Changes something. Try it with `--dry-run` first

```text
vk npm:publish:worker
```

```bash
vk npm:publish:worker --dry-run
```

### vk npm:release

Run the build task, then publish. For a release workflow.

✏️ Changes something. Try it with `--dry-run` first

```text
vk npm:release
```

```bash
vk npm:release --yes
```

### vk npm:publish:local

Reserve the name on npm with an empty version 0.0.0.

⌨️ Needs a person in a terminal

```text
vk npm:publish:local
```

```bash
vk npm:publish:local --dry-run
```

### vk npm:deprecate:reservation

Mark the placeholder versions on npm as deprecated.

⌨️ Needs a person in a terminal

```text
vk npm:deprecate:reservation [versions...]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `versions` | No | 0.0.0 and 0.0.0-stage when left out. Can be several |

```bash
vk npm:deprecate:reservation --dry-run
```

### vk npm:trust

Let a GitHub workflow publish this package without a token.

⌨️ Needs a person in a terminal

```text
vk npm:trust [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--workflow <file>` | No | The workflow that publishes. Without it: `release.yml` |

```bash
vk npm:trust --dry-run
```

## changeset

### vk changeset:add

Write a prettified changeset. Without options, it asks.

✏️ Changes something. Try it with `--dry-run` first

```text
vk changeset:add [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--bump <kind>` | No | patch, minor or major |
| `--summary <text>` | No | The title, in one line |
| `--added <text>` | No | Something new. Can be repeated |
| `--changed <text>` | No | Something that works differently. Can be repeated |
| `--fixed <text>` | No | Something that was broken. Can be repeated |
| `--removed <text>` | No | Something that is gone. Can be repeated |
| `--note <text>` | No | Something good to know. Can be repeated |
| `--diagram-file <file>` | No | File with a Mermaid diagram |
| `--body-file <file>` | No | File with the whole text, instead of a summary and points |
| `--package <name>` | No | A package of a workspace. Can be repeated |

```bash
vk changeset:add
vk changeset:add --bump minor --summary "Add a login" --added "A form with a passkey" --fixed "The blank start page"
vk changeset:add --bump patch --body-file note.md
```

### vk changeset:status

Show the changesets and the version they lead to.

👀 Only looks

```text
vk changeset:status
```

```bash
vk changeset:status
```

### vk changeset:version

Turn the changesets into a version, on a release or hotfix branch.

✏️ Changes something. Try it with `--dry-run` first

```text
vk changeset:version [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--allow-plain` | No | Also use changesets without emojis or lists |

```bash
vk changeset:version --dry-run
```

### vk changeset:notes

Print the changelog text of one version, for its GitHub Release page.

👀 Only looks

```text
vk changeset:notes [version]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `version` | No | The version or tag. Without it: the one in package.json |

```bash
vk changeset:notes v1.2.0
```

## deploy

### vk deploy:init

Write a deployment target from the provider config in this repo.

✏️ Changes something. Try it with `--dry-run` first

```text
vk deploy:init [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `--provider <id>` | No | Deployment provider, such as cloudflare-workers or digitalocean-app-platform |
| `--name <name>` | No | Target name in vk.json |
| `--config <path>` | No | Path to the provider config file, relative to the repo root |
| `--context <name>` | No | Provider CLI account context, such as a doctl auth context |

```bash
vk deploy:init --dry-run
vk deploy:init --yes --json
vk deploy:init --provider digitalocean-app-platform --context work --yes --json
```

### vk deploy:list

Show deployment targets, apps and their versions.

👀 Only looks

```text
vk deploy:list [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `target` | No | Target name from vk.json. Without it: every target |
| `--env <name>` | No | Only this environment |
| `--context <name>` | No | Provider CLI account context, such as a doctl auth context |

```bash
vk deploy:list
vk deploy:list --env production --json
vk deploy:list web --context personal --json
```

### vk deploy:logs

Show recent logs of a deployment target.

👀 Only looks

```text
vk deploy:logs [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `target` | No | Target name from vk.json. Can be left out when there is only one |
| `--env <name>` | No | Environment name |
| `--context <name>` | No | Provider CLI account context, such as a doctl auth context |
| `--limit <n>` | No | Maximum number of log entries to show. Without it: `50` |
| `--seconds <n>` | No | How many seconds to listen for live logs. Without it: `5` |

```bash
vk deploy:logs
vk deploy:logs api --env production --limit 20 --seconds 5 --json
vk deploy:logs web --context work --limit 20 --json
```

### vk deploy:preview

Put this branch on a test address.

✏️ Changes something. Try it with `--dry-run` first

```text
vk deploy:preview [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `target` | No | Target name from vk.json. Can be left out when there is only one |
| `--env <name>` | No | Environment name |
| `--remove` | No | Take the test address of this branch away |

```bash
vk deploy:preview --env staging
```

### vk deploy:run

Deploy an environment. Production asks a person in a terminal each time.

✏️ Changes something. Try it with `--dry-run` first

```text
vk deploy:run [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `target` | No | Target name from vk.json. Can be left out when there is only one |
| `--env <name>` | No | Environment name |

```bash
vk deploy:run --env staging --dry-run
vk deploy:run --env staging --yes
vk deploy:run --env production
```

### vk deploy:rollback

Go back to an earlier version. Data is not undone.

✏️ Changes something. Try it with `--dry-run` first

```text
vk deploy:rollback [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `target` | No | Target name from vk.json. Can be left out when there is only one |
| `--env <name>` | No | Environment name |
| `--to <version>` | No | Id of the version. Without it: the one before |

```bash
vk deploy:rollback --env staging
vk deploy:rollback --env production --to 11111111-1111-4111-8111-111111111111
```

### vk deploy:secret list

Show the names of the secrets, never a value.

👀 Only looks

```text
vk deploy:secret list [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `target` | No | Target name from vk.json. Can be left out when there is only one |
| `--env <name>` | No | Environment name |

```bash
vk deploy:secret list --env staging
```

### vk deploy:secret set

Set a secret. The program of the provider asks for the value.

⌨️ Needs a person in a terminal

```text
vk deploy:secret set <name> [target] [options]
```

| Takes | Needed | What it is |
| --- | --- | --- |
| `name` | Yes | Name of the secret |
| `target` | No | Target name from vk.json. Can be left out when there is only one |
| `--env <name>` | No | Environment name |

```bash
vk deploy:secret set API_KEY --env staging
```
