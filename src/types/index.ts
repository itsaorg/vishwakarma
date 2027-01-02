// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { z } from "zod";
import type { CodeHost } from "../code-host/code-host.js";
import type { vkConfigSchema } from "../config/schema.js";
import type { VersionControl } from "../vcs/version-control.js";

/** A validated `vk.json`, with defaults filled in. */
export type VkConfig = z.infer<typeof vkConfigSchema>;

/** Where a config was read from. `devenv.json` is the name vk 0.2 used. */
export type ConfigSource = "vk.json" | "package.json" | "devenv.json";

/** The result of looking for a config. */
export interface LoadedConfig {
  /** The config, or null when the repo has none. */
  config: VkConfig | null;
  source: ConfigSource | null;
  file: string | null;
  warnings: string[];
}

/** What `vk config migrate` changes. */
export interface MigrationPlan {
  target: string;
  /** The text of the new file, or null when it is there already. */
  content: string | null;
  /** The old file to delete. */
  oldFile: string | null;
  /** The `package.json` that still has the old key. */
  manifest: string | null;
}

/** How a repo relates to GitHub. `unknown` means GitHub could not be asked. */
export type RepoMode = "local-only" | "personal" | "organization" | "unknown";

/** The detected mode and what it is based on. */
export interface ModeResult {
  mode: RepoMode;
  basis: "config" | "remote" | "no-github-remote";
  owner: string | null;
  repo: string | null;
  warnings: string[];
}

/** The outcome of one child process. */
export interface ExecResult {
  /** Exit code, or null when the program could not be started. */
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a program without a shell, for 15 seconds at most. Tests pass a fake one. */
export type Exec = (
  file: string,
  args: string[],
  cwd: string,
  input?: string,
  timeoutMs?: number,
  env?: NodeJS.ProcessEnv,
) => ExecResult;

/** Runs a program a person can watch, and returns its exit code. Null means it did not start. */
export type Run = (
  command: [string, ...string[]],
  cwd: string,
  env?: NodeJS.ProcessEnv,
) => number | null;

/** Runs a command line in the system shell, and returns its exit code. */
export type Shell = (command: string, cwd: string) => number | null;

/** Options every command accepts. */
export interface GlobalOptions {
  yes: boolean;
  json: boolean;
  dryRun: boolean;
  verbose: boolean;
  quiet?: boolean;
}

/** Everything a command needs from the outside world. */
export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  /** True when a person can answer a prompt. */
  interactive: boolean;
  /** True when stderr is a terminal, so a person sees each step. */
  terminal?: boolean;
  /** Says what a long command waits for. `runCli` fills it in. */
  progress?: (text: string) => void;
  exec: Exec;
  run: Run;
  /** Runs one command line of the repo's own config in the system shell. */
  shell: Shell;
  /** What was piped in, or an empty string. */
  stdin: () => string;
  fetch: typeof fetch;
  /** Waits between two looks at something that takes a while. */
  sleep: (ms: number) => Promise<void>;
  /** The user's home folder. */
  home: string;
  /** True for root on Linux and macOS. */
  isRoot: boolean;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** One command of `vk`, as `vk commands` gives it to other programs. */
export interface CommandInfo {
  /** The words after `vk`, such as `config init` or `gh:pr:list`. */
  name: string;
  description: string;
  /** It only looks, it changes something, or it needs a person in a terminal. */
  kind: "look" | "change" | "terminal";
  arguments: { name: string; description: string; isRequired: boolean; isRepeatable: boolean }[];
  options: {
    flag: string;
    flags: string;
    description: string;
    takesValue: boolean;
    isRequired: boolean;
    isRepeatable: boolean;
    default: string | null;
  }[];
}

/** What a command returns: data for `--json`, and lines for people. */
export interface CommandResult {
  data: Record<string, unknown>;
  text: string[];
  warnings?: string[];
  /** Set when the command worked but found a problem. */
  exitCode?: 0 | 1 | 2;
}

/** An installed copy of this package inside a repo. */
export interface LocalInstall {
  root: string;
  main: string;
  version: string;
}

/** The vk version of a command that somebody typed. */
export interface Advice {
  /** The arguments for vk. */
  vk: string[];
  /** Whether it does the same, so vk can offer to run it. */
  exact: boolean;
  why: string;
  /** Set when it belongs in another folder than the current one. */
  folder?: string;
}

/** What the command guide needs to know about a repo. */
export interface GuideRepo {
  current: () => { branch: string; type: FlowType | null };
  flowOf: (branch: string) => { type: FlowType; name: string } | null;
  isMerging: () => boolean;
}

/** One command in a line of a shell. */
export interface ShellCommand {
  words: string[];
  cwd: string;
}

/** A file that loads the command guide. */
export interface GuideTarget {
  title: string;
  file: string;
  /** Why the guide cannot go in there, or null. */
  problem: string | null;
}

/** A hook in the settings of Claude Code. */
export interface ClaudeHook {
  type: string;
  if?: string;
  command?: string;
  args?: string[];
  timeout?: number;
}

/** The part of the settings of Claude Code that vk changes. */
export interface ClaudeSettings {
  hooks?: Record<string, { matcher?: string; hooks: ClaudeHook[] }[]>;
}

/** What `vk alias remove` did, or would do, with the old `devenv` command. */
export interface AliasResult {
  status: "removed" | "unchanged";
  directory: string | null;
  files: string[];
  reason: string;
}

/** The package managers the provisioner can use. */
export type PackageManagerId = "winget" | "choco" | "scoop" | "pacman" | "brew" | "apt" | "dnf";

/** How to drive one package manager. */
export interface PackageManager {
  id: PackageManagerId;
  platform: NodeJS.Platform;
  /** Whether this manager may install a package with that name. */
  accepts: (name: string) => boolean;
  install: (name: string) => [string, ...string[]];
  update: (name: string) => [string, ...string[]];
  /** Removes only this package, and refuses when other packages need it. */
  remove: (name: string) => [string, ...string[]];
  /** Succeeds with some output when this manager installed the package. */
  query: (name: string) => [string, ...string[]];
  /** Commands that list every installed package at once, and how to read each. */
  inventory: {
    command: [string, ...string[]];
    read: (output: string, names: string[]) => [name: string, state: KnownPackage][];
  }[];
  needsRoot: boolean;
}

/** The name of one tool in each package manager that has it. */
export type PackageNames = Partial<Record<PackageManagerId, string>>;

/** The command that installs, updates or removes a package. */
export interface PackagePlan {
  manager: PackageManagerId;
  name: string;
  command: [string, ...string[]];
}

/** A file to download, with the checksum it must have. */
export interface DownloadRequest {
  name: string;
  url: string;
  sha256: string;
}

/** Vendors whose install script may run. */
export type VendorId = "claude" | "grok" | "uv" | "rustup";

/** Whether a vendor script ran. */
export interface VendorScriptResult {
  url: string;
  ran: boolean;
}

/** One place where PATH is set, and whether it changed. */
export interface PathChange {
  target: string;
  changed: boolean;
}

/** A graphics card. The size is null when it shares system memory or cannot be read. */
export interface Gpu {
  name: string;
  vramBytes: number | null;
}

/** Live load of one graphics card. A missing value is null and `reasons` says why. */
export interface GpuLoad {
  name: string;
  utilizationPercent: number | null;
  memoryUsedBytes: number | null;
  memoryTotalBytes: number | null;
  temperatureC: number | null;
  source: string | null;
  reasons: {
    utilization?: string;
    memory?: string;
    temperature?: string;
  };
}

/** Live load of the processor, memory and graphics cards. */
export interface MachineLoad {
  cpu: {
    percent: number | null;
    threads: number;
    reason: string | null;
  };
  memory: {
    usedBytes: number;
    totalBytes: number;
    percent: number | null;
    reason: string | null;
  };
  gpus: GpuLoad[];
  gpuReason: string | null;
}

/** Free space on one drive. */
export interface DiskSpace {
  mount: string;
  freeBytes: number;
}

/** A folder that holds local models. */
export interface ModelStore {
  id: "ollama" | "huggingface";
  variable: string;
  folder: string;
  freeBytes: number;
}

/** Video memory tier in GB. Zero means CPU only. */
export type ModelTier = 0 | 4 | 8 | 12 | 16 | 24;

/** What the machine has. */
export interface HardwareProfile {
  cpu: { model: string; threads: number };
  ramBytes: number;
  gpus: Gpu[];
  disks: DiskSpace[];
  modelStores: ModelStore[];
  modelTier: ModelTier;
}

/** One `vk doctor` check. */
export interface DoctorCheck {
  id: string;
  state: "ok" | "warn" | "fail";
  detail: string;
  /** What to do about it, or null when nothing is wrong. */
  fix: string | null;
}

/** Groups of installers. Tools have a folder for each one in `src/installers`. */
export type InstallerCategory =
  | "vcs"
  | "runtimes"
  | "containers"
  | "cloud"
  | "ai-agents"
  | "dev-apps"
  | "creative"
  | "data"
  | "local-ai"
  | "browsers"
  | "communication"
  | "office"
  | "media"
  | "games"
  | "utilities";

/** A single-file program on GitHub Releases. GitHub publishes the checksum of each file. */
export interface ReleaseAsset {
  repo: string;
  /** Name of the file for a system, or null when there is none. */
  file: (platform: NodeJS.Platform, arch: string) => string | null;
  /** Name of the command it becomes. */
  command: string;
}

/** One program of an installer: how to find it, and every way to get it. */
export interface ToolPart {
  name: string;
  /** Any of these commands proves that it is installed. */
  commands?: string[];
  /** Refuses a command of the same name from somebody else. */
  genuine?: (file: string) => boolean;
  /** Any of these commands proves it by succeeding with some output. */
  probes?: [string, ...string[]][];
  /** Any of these files or folders proves it. `~` and `%NAME%` are filled in. */
  paths?: string[];
  packages?: PackageNames;
  /** Its name in the Microsoft Store, which updates it by itself. */
  store?: string;
  /** Its package on npm, when only that one tells the newest version. */
  registry?: string;
  /** Its folder on Windows, when its installer stops while a program from there runs. */
  closeFirst?: (found: string) => string | null;
  /** Its key in the list of installed apps of Windows, when Windows may refuse to remove it. */
  uninstallKey?: string;
  /** Extra arguments for a first install with winget. */
  wingetArgs?: string[];
  release?: ReleaseAsset;
  vendor?: VendorId;
  /** Arguments for `uv` that install and update it. */
  uv?: { install: string[]; update: string[] };
  /** A package that npm installs for the whole machine. */
  npm?: string;
  /** The program's own update command. */
  selfUpdate?: [string, ...string[]];
  /** Where a person gets it when nothing else works. */
  page: string;
  /** Opens the page for a person, because there is no other way to install it. */
  openPage?: boolean;
  /** Rough size on disk, for tools of more than 1 GB. */
  sizeBytes?: number;
}

/** What an installer needs from the command that runs it. */
export interface InstallContext {
  cli: CliContext;
  options: GlobalOptions;
  confirm: (message: string) => Promise<boolean>;
  /** Runtime versions from the config. */
  runtimes: Partial<Record<string, string>>;
  modelTier: ModelTier;
  arch: string;
  freeBytes: (folder: string) => number;
}

/** What happened to one program. */
export interface PartResult {
  name: string;
  status:
    "present" | "missing" | "installed" | "updated" | "removed" | "planned" | "manual" | "failed";
  detail: string;
}

/** How a person signs in to a tool. The tool does all of it, so `vk` never sees a secret. */
export interface SignInSpec {
  /** Opens the sign-in of the tool. */
  login: [string, ...string[]];
  /** Arguments that end with 0 when somebody is signed in. Left out when the tool has none. */
  check?: string[];
  /** Refuses a command of the same name from somebody else. */
  genuine?: (file: string) => boolean;
}

/** Whether a tool is signed in. */
export interface SignInResult {
  id: string;
  title: string;
  status: "signed-in" | "signed-out" | "unknown" | "missing";
  detail: string;
  /** What a person can run to sign in. */
  command: string;
}

/** A package that is installed. `latest` is null when its manager does not say. */
export interface KnownPackage {
  version: string | null;
  latest: string | null;
}

/** How one program of a tool is on this machine. `source` is who installed it. */
export interface PartState extends KnownPackage {
  name: string;
  isInstalled: boolean;
  hasUpdate: boolean;
  source: string | null;
}

/** One line of `vk machine list`. */
export interface InventoryItem extends Omit<PartState, "name"> {
  id: string;
  title: string;
  about: string;
  category: InstallerCategory;
  kind: "tool" | "app";
  /** Whether vk can install it here. Otherwise its page has to do. */
  canInstall: boolean;
  /** Whether vk can remove it. Only what a package manager reports, and nothing that vk needs. */
  canUninstall: boolean;
  page: string;
  parts: PartState[];
}

/** The facts about one tool. `defineInstaller` turns them into an installer. */
export interface InstallerSpec {
  id: string;
  category: InstallerCategory;
  title: string;
  /** What it is for, in a few words. */
  about: string;
  /** An app has a window. Everything else is a tool. */
  kind?: "app";
  /** Left out of every profile. Only its id installs it. */
  onRequest?: boolean;
  /** Part of the base set, which installs without being asked for by name. */
  base?: boolean;
  /** Left out in CI, unless somebody names it or the repo lists it. */
  forPeople?: boolean;
  /** Installers that must run first. */
  needs?: string[];
  /** Skipped on a machine below this tier. */
  minTier?: ModelTier;
  parts: (context: InstallContext) => ToolPart[];
  signIn?: SignInSpec;
  /** What a person should know. Shown once, when the tool is installed. */
  notes?: (context: InstallContext) => string[];
}

/** One tool in the registry. */
export interface Installer extends Omit<InstallerSpec, "parts"> {
  partsOf: InstallerSpec["parts"];
  detect: (context: InstallContext) => PartResult[];
  install: (context: InstallContext) => Promise<PartResult[]>;
  update: (context: InstallContext) => Promise<PartResult[]>;
  verify: (context: InstallContext) => PartResult[];
}

/** What happened to one tool. */
export interface InstallerResult {
  id: string;
  status: PartResult["status"] | "skipped";
  parts: PartResult[];
  notes: string[];
}

/** What `vk machine ssh` was asked for. */
export interface SshRequest {
  name?: string | undefined;
  email?: string | undefined;
}

/** One step of `vk machine ssh`. A `manual` step is one only a person can do. */
export interface SshStep {
  id: "key" | "agent" | "git-identity" | "git-signing" | "github-authentication" | "github-signing";
  state: "ok" | "todo" | "done" | "manual" | "failed";
  detail: string;
  /** Commands of a `todo` step, in order. */
  commands: [string, ...string[]][];
}

/** What `vk vcs clone` was asked for. */
export interface CloneRequest {
  /** A name on GitHub, or an address. */
  source: string;
  folder?: string | undefined;
  branch?: string | undefined;
}

/** The tasks a config can define. */
export type TaskName = "setup" | "check" | "build" | "test" | "dev";

/** The Git hooks `vk` manages. */
export type HookName = "pre-commit" | "commit-msg" | "pre-push";

/** What happened to one hook file. */
export interface HookFile {
  hook: HookName;
  file: string;
  status: "installed" | "unchanged" | "kept";
}

/** The branch types of Git Flow. */
export type FlowType = keyof VkConfig["gitFlow"]["prefixes"];

/** One branch of Git Flow and where it goes. */
export interface FlowBranch {
  type: FlowType;
  name: string;
  branch: string;
  /** The branch it starts from. */
  base: string;
  /** The branch its pull request goes to. */
  target: string;
}

/** Everything a Git Flow command knows about the repo. */
export interface FlowContext {
  cli: CliContext;
  options: GlobalOptions;
  config: VkConfig["gitFlow"];
  /** The checkout the command runs in. */
  root: string;
  /** The main checkout, which owns the linked worktrees. */
  main: string;
  /** The version control system, in `root`. */
  vcs: VersionControl;
  hasRemote: boolean;
  /** Where the pull requests are, or null when this repo has none. */
  host: CodeHost | null;
}

/** What Git Flow needs to know about an issue. */
export interface FlowIssue {
  number: number;
  title: string;
  state: "OPEN" | "CLOSED";
  assignees: string[];
}

/** What `vk gf:<type>:publish` was asked for. */
export interface PublishRequest {
  title?: string;
  bodyFile?: string;
  draft?: boolean;
  label?: string[];
  assignee?: string[];
  /** Skips the check for a changeset. */
  allowNoChangeset?: boolean;
}

/** The sum of all checks of a pull request. */
export type CheckState = "none" | "pending" | "failed" | "green";

/** Which rules a merge may skip. */
export interface MergeRequest {
  /** Merge an open pull request instead of stopping at it. */
  merge?: boolean;
  admin?: boolean;
  allowUnapproved?: boolean;
  allowNoChecks?: boolean;
}

/** One checkout of a repo. */
export interface Worktree {
  path: string;
  branch: string | null;
}

/** One label of `.github/labels.json`. */
export interface LabelSpec {
  name: string;
  color: string;
  description: string;
  /** Older names. `--migrate` moves their issues here and then removes them. */
  aliases: string[];
}

/** One change that `vk gh:label:sync` makes. */
export interface LabelChange {
  action: "create" | "update" | "rename" | "merge";
  name: string;
  /** The old label of a rename or merge. */
  from?: string;
  label: LabelSpec;
}

/** One field of a board definition. */
export interface BoardField {
  name: string;
  type: "SINGLE_SELECT" | "ITERATION" | "TEXT" | "NUMBER" | "DATE";
  options?: { name: string; color: string; description: string }[] | undefined;
  durationDays?: number | undefined;
}

/** A board definition, kept as JSON in `.github/project.json`. */
export interface BoardSpec {
  title: string;
  description: string;
  readme: string;
  template: boolean;
  fields: BoardField[];
  views: { name: string; layout: string; filter?: string | undefined }[];
}

/** One signed-in GitHub CLI account, never with its token. */
export interface GithubAccount {
  host: string;
  login: string;
  active: boolean;
  state: string;
  scopes: string[];
  gitProtocol: string | null;
}

/** One GitHub organization returned by `vk gh:work:list`. */
export interface GithubWorkOrg {
  login: string;
}

/** One GitHub Project v2 returned by `vk gh:work:list`. */
export interface GithubWorkProject {
  owner: string;
  number: number;
  title: string;
  url: string;
  closed: boolean;
}

/** One GitHub repository returned by `vk gh:work:list`. */
export interface GithubWorkRepo {
  owner: string;
  /** `owner/repo` */
  name: string;
  url: string;
  private: boolean;
  archived: boolean;
}

/** One open issue or pull request returned by `vk gh:work:list`. */
export interface GithubWorkItem {
  owner: string;
  /** `owner/repo` */
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string | null;
  labels: string[];
  assignees: string[];
  draft?: boolean;
}

/** One resource that `vk gh:work:list` could not read and why. */
export interface GithubWorkFailure {
  what: "organizations" | "projects" | "repos" | "issues";
  target: string;
  reason: string;
}

/** Everything `vk gh:work:list` read for one account. */
export interface GithubWork {
  account: string;
  organizations: GithubWorkOrg[];
  projects: GithubWorkProject[];
  repos: GithubWorkRepo[];
  issues: GithubWorkItem[];
  pullRequests: GithubWorkItem[];
  unreadable: GithubWorkFailure[];
}

/** Where a program such as `gh` or `npm` runs. */
export interface GhRunner {
  context: CliContext;
  root: string;
}

/** The repo a GitHub command works on. */
export interface GithubRepo extends GhRunner {
  owner: string;
  repo: string;
  config: VkConfig | null;
}

/** Who can see a repo. */
export type Visibility = "public" | "private";

/** One check of a pull request. */
export interface PullCheck {
  name: string;
  /** What the host says, such as `success` or `in_progress`. */
  result: string;
}

/** A pull request on any host. */
export interface Pull {
  number: number;
  title: string;
  url: string;
  state: "open" | "merged" | "closed";
  draft: boolean;
  author: string | null;
  /** The branch with the change, and its last commit. */
  head: string;
  headCommit: string;
  /** Whether that branch is in another repo. */
  fork: boolean;
  /** The branch that it goes to. */
  base: string;
  /** Whether it must take in its base branch first. */
  behind: boolean;
  /** Whether the base branch cannot be merged by itself. Null while the host works that out. */
  conflict: boolean | null;
  review: "approved" | "changes-requested" | "review-required" | null;
  checks: PullCheck[];
  /** The sum of the checks. */
  checkState: CheckState;
}

/** What became of the pull request of a branch. */
export interface PullOutcome {
  url: string;
  state: Pull["state"];
  headCommit: string;
  mergeCommit: string | null;
}

/** A pull request to open. */
export interface PullDraft {
  head: string;
  base: string;
  title: string;
  body: string;
  draft?: boolean;
  labels?: string[];
  assignees?: string[];
}

/** An issue to create. */
export interface IssueDraft {
  title: string;
  body: string;
  labels: string[];
  assignees: string[];
  milestone?: string | undefined;
}

/** An issue as its host knows it. */
export interface HostedIssue {
  number: number;
  title: string;
  url: string;
  id: string;
}

/** A milestone. `due` is a day such as `2027-01-31`. */
export interface Milestone {
  number: number;
  title: string;
  description: string | null;
  due: string | null;
  url: string;
}

/** One run of a workflow. `conclusion` is null while it runs. */
export interface WorkflowRun {
  id: number;
  title: string;
  ref: string | null;
  status: string;
  conclusion: string | null;
  url: string;
}

/** What `vk gh:issue:create` was asked for. */
export interface IssueRequest {
  title: string;
  bodyFile: string;
  label?: string[];
  assignee?: string[];
  milestone?: string;
}

/** What `vk gh:milestone:ensure` was asked for. */
export interface MilestoneRequest {
  description?: string;
  due?: string;
  /** Another repo of the same owner that already has the milestone. */
  copyFrom?: string;
}

/** The npm package of this repo. */
export interface NpmPackage extends GhRunner {
  name: string;
  version: string;
  /** The whole package.json. */
  manifest: Record<string, unknown>;
}

/** A dependency that is behind. */
export interface OutdatedPackage {
  name: string;
  current: string | null;
  /** The highest version that package.json allows. */
  wanted: string;
  latest: string;
  /** False when `.github/dependabot.yml` skips this update on purpose. */
  debt: boolean;
}

/** What `vk changeset:add` was asked for. */
export interface ChangesetRequest {
  bump?: string;
  summary?: string;
  bodyFile?: string;
  package?: string[];
  added?: string[];
  changed?: string[];
  fixed?: string[];
  removed?: string[];
  note?: string[];
  /** File with a Mermaid diagram. */
  diagramFile?: string;
}

/** One list of a changeset. */
export interface NoteSection {
  key: "added" | "changed" | "fixed" | "removed" | "note";
  emoji: string;
  title: string;
}

/** The states of a card, in board order. */
export type CardStatus = "backlog" | "ready" | "in-progress" | "in-review" | "blocked" | "done";

/** Who wants to work on a card, and as what. */
export interface ClaimRequest {
  agent: string;
  role?: string | undefined;
  /** Name of the device, for people who look at the card. */
  device: string;
  /** Minutes until the claim runs out, unless it is renewed. Null means never. */
  lease: number | null;
  /** Also claims a card in progress whose lease ran out. */
  takeOver: boolean;
}

/** One claim on a card. */
export interface ClaimDetails {
  id: string;
  agent: string;
  device: string | null;
  lease: number | null;
  claimedAt: string;
  /** When the agent last renewed the claim. */
  seenAt: string;
  expiresAt: string | null;
  expired: boolean;
}

/** One issue on the board, or one task without GitHub. */
export interface Card {
  /** `owner/name`, or null for a local task. */
  repo: string | null;
  number: number;
  title: string;
  url: string | null;
  status: CardStatus;
  /** For example `high`. */
  priority: string | null;
  size: string | null;
  role: string | null;
  agent: string | null;
  labels: string[];
  assignees: string[];
}

/** Everything about one card. */
export interface CardDetails extends Card {
  body: string;
  /** The agent whose claim counts, or null when nobody has it. */
  claimedBy: string | null;
  /** That claim, or null when nobody has the card or an older vk claimed it in a local file. */
  claim: ClaimDetails | null;
}

/** Which cards to list. */
export interface CardFilter {
  status?: CardStatus;
  role?: string;
  agent?: string;
  repo?: string;
  /** A login on GitHub. */
  assignee?: string;
}

/** Which open pull requests to list. */
export interface PullFilter {
  /** A login on the host, or `@me`. */
  assignee?: string;
  author?: string;
  reviewer?: string;
  /** Names of branches. */
  head?: string;
  base?: string;
}

/** The cards of the board. `cards` is null when nothing changed since the ETag. */
export interface CardList {
  cards: Card[] | null;
  /** Pass it on to ask again without using up the rate limit. */
  etag: string | null;
}

/** Where cards live: a GitHub Project, or `.agents/tasks.json` without GitHub. */
export interface Board {
  /** Claims a card that is ready. Throws with exit code 2 when somebody else was first. */
  claim: (card: number, request: ClaimRequest) => ClaimDetails;
  /** Tells that the agent still works. Throws with exit code 2 when the claim no longer counts. */
  renew: (card: number, id: string) => ClaimDetails;
  /** Moves a card, when the state machine allows it. */
  move: (card: number, status: CardStatus) => void;
  status: (card: number) => CardStatus;
  /** Lists the open cards, or the ones that are done. */
  list: (done: boolean, since?: string) => CardList;
  view: (card: number) => CardDetails;
}

/** The deployment providers `vk` can read. */
export type DeployProviderId = "cloudflare-workers" | "digitalocean-app-platform";

/** One deployment target configured in `vk.json`. */
export interface DeployTarget {
  provider: DeployProviderId;
  app: string;
  config?: string | undefined;
  context?: string | undefined;
  environments: string[];
}

/** A deployment target detected from a provider config file in a repo. */
export interface DetectedDeployTarget {
  name: string;
  target: DeployTarget;
}

/** One deployed version of an app. */
export interface DeployVersion {
  id: string;
  number: number | null;
  createdAt: string | null;
  author: string | null;
  message: string | null;
  tag: string | null;
  active: boolean | null;
  percentage: number | null;
  source: string | null;
}

/** One log entry from a deployed app. */
export interface DeployLogEntry {
  timestamp: string | null;
  level: string | null;
  message: string;
  outcome: string | null;
}

/** What one environment of a deployment target reports. */
export interface DeployEnvironmentStatus {
  environment: string | null;
  app: string;
  versions: DeployVersion[];
  error: string | null;
}

/** What one deployment target reports in `vk deploy:list`. */
export interface DeployTargetStatus {
  name: string;
  provider: DeployProviderId;
  app: string;
  config: string | null;
  context: string | null;
  environments: DeployEnvironmentStatus[];
}

/** How to inspect one deployment provider. Read-only: never deploys. */
export interface DeployProvider {
  id: DeployProviderId;
  title: string;
  /** The CLI command that proves this provider's tool is available. */
  command: string;
  /** Whether the provider accepts a CLI account context (such as `doctl --context`). */
  supportsContext?: boolean;
  /** Detects a target from a config file in `root`, or null when absent. */
  detect: (root: string, configPath?: string) => DetectedDeployTarget | null;
  /** Optional command that maps a target's app name to a provider app id. Returns null when not needed. */
  resolveAppCommand?: (target: DeployTarget) => [string, ...string[]] | null;
  /** Parses the output of `resolveAppCommand` into a provider app id. */
  parseAppId?: (output: string, target: DeployTarget) => string;
  /** Command that lists versions for a target (and optional environment). */
  versionsCommand: (target: DeployTarget, environment?: string) => [string, ...string[]];
  /** Parses the output of `versionsCommand`. */
  parseVersions: (output: string) => DeployVersion[];
  /** Optional command that lists active deployments with traffic splits. */
  deploymentsCommand?: (target: DeployTarget, environment?: string) => [string, ...string[]];
  /** Parses the output of `deploymentsCommand` into version id -> traffic percentage. */
  parseDeployments?: (output: string) => Map<string, number>;
  /** Command that reads recent logs for a target (and optional environment). */
  logsCommand: (
    target: DeployTarget,
    options: { environment?: string | undefined; limit?: number | undefined },
  ) => [string, ...string[]];
  /** Parses the output of `logsCommand`. */
  parseLogs: (output: string, limit?: number) => DeployLogEntry[];
  /** How to change a deployment. Without it, vk only reads from this provider. */
  change?: DeployChanges;
}

/** How a command asks a person. Tests pass fake ones. */
export interface Asking {
  confirm: (message: string) => Promise<boolean>;
  ask: (message: string, fallback: string) => Promise<string>;
}

/** The target and the environment that a command changes. */
export interface DeployPlace {
  root: string;
  name: string;
  target: DeployTarget;
  environment: string | undefined;
  change: DeployChanges;
  /** Such as `api (staging)`. */
  label: string;
}

/** What a change of a deployment does, and what a person should know before it. */
export interface DeployPlan {
  plan: string[];
  notes: string[];
  app: string;
  environment: string | undefined;
  /** It costs money, so a person confirms it each time, also outside of production. */
  costs?: boolean | undefined;
}

/** What a provider may look at before it plans a change. */
export interface DeployJob {
  target: DeployTarget;
  environment?: string | undefined;
  /** Such as `api (staging)`. */
  label: string;
  /** The branch that is checked out, and `main at abc1234`. */
  branch: string;
  message: string;
  hasChanges: boolean;
  /** The address of the repo, and whether the branch is there. */
  remoteUrl: () => string | null;
  isPushed: () => boolean;
  /** Runs a command that only reads, and gives its output. */
  read: (command: [string, ...string[]]) => string;
}

/** One change of a deployment, ready to be shown and then made. */
export interface DeployStep {
  plan: string;
  notes: string[];
  command: [string, ...string[]];
  /** What the command reads, so that it needs no file. */
  input?: string;
  /** It starts something that costs money, so a person confirms it each time. */
  costs?: boolean;
  /** It works with the data of production, so an agent may not do it. */
  usesLiveData?: boolean;
  /** The output is read instead of shown. */
  isQuiet?: boolean;
  data: Record<string, unknown>;
  done: (output: string) => { data?: Record<string, unknown>; text: string[] };
}

/** How a provider changes a deployment. */
export interface DeployChanges {
  /** Puts the branch on a test address. */
  preview: (job: DeployJob) => DeployStep;
  /** Takes the test address of the branch away. */
  removePreview: (job: DeployJob) => DeployStep;
  run: (job: DeployJob) => DeployStep;
  /** Goes to the version `to`, or else to the one before. */
  rollback: (job: DeployJob, to?: string) => DeployStep;
  secrets?: DeploySecrets;
}

export interface DeploySecrets {
  listCommand: (target: DeployTarget, environment?: string) => [string, ...string[]];
  /** Only the names. */
  parse: (output: string) => string[];
  setCommand: (target: DeployTarget, name: string, environment?: string) => [string, ...string[]];
}

/** Runs one command: reads the global options, prints the result and keeps the exit code. */
export type Runner = (
  action: (options: GlobalOptions) => CommandResult | Promise<CommandResult>,
) => Promise<void>;
