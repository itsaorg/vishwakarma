# 🧭 vk, step by step

This guide goes from an empty machine to a released package, one command after the other. Each step says what you type, what you get, and how you know that it worked. [USAGE.md](USAGE.md) explains each topic, and [COMMANDS.md](COMMANDS.md) lists every command and option.

- [🧱 Part 1: Get the machine ready](#-part-1-get-the-machine-ready)
- [📥 Part 2: Get a repo ready](#-part-2-get-a-repo-ready)
- [🔨 Part 3: Make a change](#-part-3-make-a-change)
- [🚀 Part 4: Release](#-part-4-release)
- [🔁 Part 5: Keep things current](#-part-5-keep-things-current)
- [🩹 When something stops you](#-when-something-stops-you)

```mermaid
flowchart LR
    M["Machine"] --> R["Repo"] --> C["Change"] --> P["Pull request"] --> L["Release"]
    L --> C
```

**Three habits that always help**

| Add         | To                                                                          |
| ----------- | --------------------------------------------------------------------------- |
| `--dry-run` | See what a command would do. Nothing changes                                |
| `--yes`     | Answer every question with yes, for scripts and agents                      |
| `--json`    | Get one JSON object, for other programs                                     |

After each command, `vk` exits with `0` when it worked, `1` for an error, and `2` when a rule or somebody else's work is in the way.

## 🧱 Part 1: Get the machine ready

### Step 1. Install vk

You need [Node.js 26](https://nodejs.org/) and Git. Install `vk` for the whole machine:

```bash
npm install --global @itsaorg/vishwakarma
vk --version
```

The second line prints the version. When your terminal does not know `vk`, close it and open a new one.

### Step 2. See what is missing

```bash
vk doctor
```

Each line is a check of this machine: runtimes, tools, PATH, Git, the GitHub sign-in and disk space. A failed one has its fix next to it. Failures are normal on a new machine, and the next steps solve them.

### Step 3. Install the tools

Look first, then install:

```bash
vk machine install --dry-run
vk machine install
```

You get Git, Git Flow, the GitHub CLI, uv, Python and [Barbarik](https://github.com/itsaorg/barbarik). Tools that are there already are skipped. Name others when you want them:

```bash
vk machine install claude-cli vscode
```

### Step 4. Sign in

```bash
vk machine signin
```

It shows which tools are signed in, and opens the sign-in of each other one. You sign in with the tool itself, so `vk` never sees a password or token.

### Step 5. Create an SSH key and sign your commits

```bash
vk machine ssh --dry-run
vk machine ssh
```

It asks for your name, your email and a passphrase. Then it creates the key, adds it to GitHub, and signs your commits with it. On GitHub, your next commits say "Verified".

### Step 6. Let vk remind you (optional)

```bash
vk guide on
```

When you type `git commit` or `gh pr create` out of habit, your terminal shows the `vk` command for it. `vk guide off` takes it out again.

**Check:** `vk doctor` shows no failed check.

## 📥 Part 2: Get a repo ready

### Step 7. Get the repo

For a repo that is on GitHub already:

```bash
vk vcs clone acme/app
```

It clones, starts on `develop`, adds the hooks, and offers to run the setup of the repo. Go into the new folder and continue with step 9.

For a new project, first make a folder with a Git repo that has the branches `main` and `develop`, and one commit. Then put it on GitHub:

```bash
vk gh:repo:create acme/app --private --dry-run
vk gh:repo:create acme/app --private
```

It creates the repo, pushes both branches, and allows merge commits only.

### Step 8. Write the config

```bash
vk config init
vk config validate
```

The first line writes `.vishwakarma/vk.json`. Open it, and put the commands of your repo under `tasks`. The second line checks the file. This is a small example:

```json
{
  "$schema": "https://raw.githubusercontent.com/itsaorg/vishwakarma/main/schema/vk.schema.json",
  "name": "app",
  "tasks": {
    "setup": ["npm install"],
    "check": ["npm run lint", "npm test"],
    "build": ["npm run build"]
  },
  "hooks": { "pre-push": ["npm test"] }
}
```

### Step 9. Run the tasks

```bash
vk run
vk setup
vk check
```

`vk run` lists the tasks. `vk setup` and `vk check` run them, and stop at the first command that fails.

### Step 10. Guard main and develop

```bash
vk hook install
vk gh:org:ruleset --dry-run
vk gh:org:ruleset
```

The hooks stop a direct commit or push on your machine. The ruleset does the same on GitHub, for everybody. From now on, changes come in only through pull requests. They need no approval, so you can also work alone.

### Step 11. Add labels and a board (optional)

Put your labels into `.github/labels.json`. Then:

```bash
vk gh:label:sync --dry-run
vk gh:label:sync
vk gh:project:init --dry-run
vk gh:project:init
```

The last line creates a GitHub Project with a column for each status. GitHub asks for one more permission the first time: `gh auth refresh -s project`.

**Check:** `vk info` shows the repo, its config and its GitHub mode.

## 🔨 Part 3: Make a change

### Step 12. Write the issue

Write the text into a file, such as `issue.md`:

```bash
vk gh:issue:create --title "Add login" --body-file issue.md
```

It prints the number of the issue, and a name for the branch. The next steps use the number 12.

### Step 13. Claim the card (only with a board)

```bash
vk gh:issue:move 12 --status ready
vk gh:issue:list --status ready
vk gh:issue:claim 12 --agent claude
```

A claim says that somebody works on it. When another one was first, you get exit code `2`, so take another card.

### Step 14. Start a branch

```bash
vk gf:feature:start 12-add-login
```

You are now on `feature/12-add-login`, made from the newest `develop`. Use `gf:bugfix:start` for a repair. Add `--worktree` to work in a second folder, while this one stays as it is.

### Step 15. Work, then commit

```bash
vk check
vk git:commit --all --message "feat: add login"
```

The hooks of the repo run first. When one fails, nothing is committed, and you see why. Commit as often as you like.

### Step 16. Stay close to develop

```bash
vk git:sync:base
```

It merges the newest `develop` into your branch. When both changed the same lines, solve the conflict in your editor and commit.

### Step 17. Describe the change for your users

This step is for repos with [Changesets](https://github.com/changesets/changesets):

```bash
vk changeset:add --bump minor --summary "Add a login" --added "A form with a passkey"
vk git:commit --all --message "docs: add a changeset"
```

Use `patch` for a repair, `minor` for something new, and `major` when somebody has to change their code.

### Step 18. Open the pull request

```bash
vk gf:feature:publish --title "feat: add login" --body-file pr.md
```

It pushes the branch and opens a pull request into `develop`. The pull request closes issue 12 when it is merged. Use `--allow-no-changeset` for a change that users do not notice.

### Step 19. Wait for the checks

```bash
vk gh:pr:list
vk gh:pr:checks 34 --watch
```

The second line waits, and exits with `1` when a check failed. Then read why:

```bash
vk gh:run:logs ci.yml feature/12-add-login
```

Repair it, commit, and run `vk gf:feature:publish` again. It pushes to the same pull request.

### Step 20. Review and merge

Write your review into a file, such as `review.md`:

```bash
vk gh:pr:review:merge 34 --body-file review.md --dry-run
vk gh:pr:review:merge 34 --body-file review.md
```

It posts the review, merges with a merge commit, closes the issue and removes the branch. It refuses while a check fails or still runs. When somebody merged on GitHub instead, run `vk gf:feature:finish`.

**Check:** `vk git:pull` on `develop` brings your merged change.

## 🚀 Part 4: Release

### Step 21. Prepare npm, once for each package

```bash
vk npm:publish:local --dry-run
vk npm:publish:local
vk npm:trust
```

Your repo needs a workflow `.github/workflows/release.yml` that runs `vk npm:release --yes` for each tag. [The one of ts-blueprint](https://github.com/itsaorg/ts-blueprint/blob/main/.github/workflows/release.yml) is a good start. `npm:publish:local` reserves the name with an empty version. `npm:trust` lets the workflow `release.yml` publish without a token. npm asks you for a password in the terminal, so an agent cannot do this step. Skip it when your repo is not an npm package.

### Step 22. Start the release branch

```bash
vk changeset:status
vk npm:deps:outdated
vk gf:release:start 1.1.0
vk changeset:version
```

`changeset:status` says which version the changesets lead to. The last line uses them up: it writes the changelog and the new version.

### Step 23. Check and publish the branch

```bash
vk check
vk npm:pack:smoke
vk git:commit --all --message "chore(release): version 1.1.0"
vk gf:release:publish
```

`npm:pack:smoke` looks into the package and refuses files that do not belong there. The last line opens a pull request into `main`.

### Step 24. Merge, tag and publish

```bash
vk gh:pr:checks 40 --watch
vk gh:pr:review:merge 40 --body-file review.md
```

It merges into `main`, makes the tag `v1.1.0` and pushes it. The tag starts the release workflow, which runs `vk npm:release --yes`.

Add `--dry-run` to see every step first.

When `develop` takes changes only through pull requests, as after step 10, the command opens one for the way back, waits for its checks and merges it. When a check fails there, your release is not affected. Repair it, then run:

```bash
vk gf:release:finish
```

### Step 25. Check the release

```bash
vk gh:release:status v1.1.0 --watch
vk npm:list-published-versions
```

npm can need a few minutes until it shows a new version.

### When a release is broken

A hotfix starts from `main`, not from `develop`. Number 41 is the issue about the problem:

```bash
vk gf:hotfix:start 1.1.1 --issue 41
vk changeset:add --bump patch --summary "Repair the start page" --fixed "The blank start page"
vk git:commit --all --message "fix: open the start page again"
vk changeset:version
vk git:commit --all --message "chore(release): version 1.1.1"
vk gf:hotfix:publish
```

Then go on with step 24. When a release branch is open at the same time, the hotfix goes into it too, or `vk` tells you to merge it there.

## 🔁 Part 5: Keep things current

```bash
vk npm:deps:outdated
vk npm:deps:update
vk gh:pr:dependabot list
vk gh:pr:dependabot merge 35
vk machine update
npm install --global @itsaorg/vishwakarma@latest
```

The last line updates `vk` itself. A repo that pins `vk` keeps its own version, and the global `vk` uses that one there.

**Prefer a page over a terminal?** [Barbarik](https://github.com/itsaorg/barbarik) has one. `brk ui` shows every `vk` command as a form, with a preview before it changes something.

To remove `vk`, run `vk guide off`, and then `npm uninstall --global @itsaorg/vishwakarma`. The hooks in a repo belong to the repo, so they stay.

## 🩹 When something stops you

| You see                                          | What to do                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `vk` is not recognized                           | Open a new terminal. Then check that `npm prefix --global` is in your PATH                        |
| `Pass --yes to go ahead`                         | No person can answer there, such as in a script. Add `--yes`, or look first with `--dry-run`      |
| A commit to `main` or `develop` is refused       | Put your changes aside with `git stash`, run `vk gf:feature:start`, and get them back with `git stash pop`                                |
| `has no changeset`                               | Run `vk changeset:add`, or add `--allow-no-changeset` when users do not notice the change         |
| A dependency is behind when you start a release  | Update it on a branch of its own, or add `--allow-outdated`                                       |
| Exit code `2` from `gh:issue:claim`              | Somebody else has the card. Take another one                                                      |
| `gf:feature:finish` says it is not merged        | Merge the pull request first, or add `--merge`                                                    |
| An action such as `checkout@v7` is marked in VS Code | The editor could not ask GitHub. Run "Developer: Reload Window", or sign in to GitHub there again |
| Something else                                   | Run it again with `--verbose`, and run `vk doctor`                                                |
