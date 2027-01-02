// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { z } from "zod";

/** Public address of the JSON Schema that editors use. */
export const SCHEMA_URL =
  "https://raw.githubusercontent.com/itsaorg/vishwakarma/main/schema/vk.schema.json";

/** The address vk 0.2 used. */
export const OLD_SCHEMA_URL =
  "https://raw.githubusercontent.com/itsaorg/vishwakarma/main/schema/devenv.schema.json";

const id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, digits and single dashes.");
const command = z.string().trim().min(1, "A command cannot be empty.");
const commands = z.array(command);
const version = z
  .string()
  .regex(/^\d+(?:\.\d+){0,2}$/, 'Use a version such as "26" or "3.13", in quotes.');
const owner = z
  .string()
  .regex(
    /^(?:@[\w-]+(?:\/[\w.-]+)?|[^\s@]+@[^\s@]+)$/,
    "Use @user, @org/team or an email address.",
  );
const branch = z.string().regex(/^[^\s~^:?*[\\]+$/, "This is not a valid branch name.");

/** Allowed characters for a deployment target's app name. */
export const DEPLOY_APP_PATTERN = /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/;

/** Allowed characters for a deployment environment name. */
export const DEPLOY_ENV_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

/** Allowed characters for a relative deployment config path. */
export const DEPLOY_CONFIG_PATTERN = /^[a-zA-Z0-9._ ][a-zA-Z0-9._ /-]*$/;

/** Allowed characters for a provider CLI account context (such as `doctl --context`). */
export const DEPLOY_CONTEXT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

/** Checks that a deployment config path stays relative, inside the repo and shell-safe. */
export function isSafeDeployConfig(value: string): boolean {
  const trimmedStart = value.trimStart();
  return (
    value.trim().length > 0 &&
    DEPLOY_CONFIG_PATTERN.test(value) &&
    !trimmedStart.startsWith("-") &&
    !trimmedStart.startsWith("/") &&
    !value.split("/").includes("..")
  );
}

const environment = z
  .string()
  .regex(DEPLOY_ENV_PATTERN, "Use letters, digits, dashes and underscores.");
const deploymentTarget = z.strictObject({
  provider: z
    .enum(["cloudflare-workers", "digitalocean-app-platform"])
    .describe("Deployment provider that runs this target."),
  app: z
    .string()
    .min(1)
    .regex(
      DEPLOY_APP_PATTERN,
      "Use letters, digits, dashes and underscores, and do not start with a dash.",
    )
    .describe("App or Worker name in the provider."),
  config: z
    .string()
    .min(1)
    .regex(
      DEPLOY_CONFIG_PATTERN,
      "Use a relative path with letters, digits, spaces and . _ - /, not starting with -.",
    )
    .refine(
      isSafeDeployConfig,
      "Use a relative path inside the repo without '..', not starting with -.",
    )
    .optional()
    .describe("Path to the provider config file, relative to the repo root."),
  context: z
    .string()
    .min(1)
    .regex(
      DEPLOY_CONTEXT_PATTERN,
      "Use letters, digits, dots, dashes and underscores, and do not start with a dash.",
    )
    .optional()
    .describe("Provider CLI account context, such as a doctl auth context."),
  environments: z
    .array(environment)
    .default([])
    .describe('Named environments of this target, for example ["staging", "production"].'),
});

/** The shape of `.vishwakarma/vk.json` and of the `vishwakarma` key in `package.json`. */
export const vkConfigSchema = z
  .strictObject({
    $schema: z.string().optional(),
    name: z.string().trim().min(1).describe("Name of the repo."),
    runtimes: z
      .strictObject({
        node: version.optional(),
        python: version.optional(),
        rust: version.optional(),
        "c-cpp": version.optional(),
      })
      .default({})
      .describe('Runtime versions, for example { "node": "26", "python": "3.13" }.'),
    tools: z.array(id).default([]).describe("Installer ids this repo needs."),
    tasks: z
      .object({
        setup: commands.optional(),
        check: commands.optional(),
        build: commands.optional(),
        test: commands.optional(),
        dev: commands.optional(),
      })
      .catchall(commands)
      .default({})
      .describe("Commands for each task, run in order. Run a task of your own with vk run."),
    hooks: z
      .strictObject({
        "pre-commit": commands.optional(),
        "commit-msg": commands
          .optional()
          .describe("Each command gets the file with the commit message as its last argument."),
        "pre-push": commands.optional(),
      })
      .default({})
      .describe("Commands for each Git hook, run in order."),
    gitFlow: z
      .strictObject({
        branches: z
          .strictObject({ main: branch.default("main"), develop: branch.default("develop") })
          .prefault({}),
        prefixes: z
          .strictObject({
            feature: branch.default("feature/"),
            bugfix: branch.default("bugfix/"),
            hotfix: branch.default("hotfix/"),
            release: branch.default("release/"),
            support: branch.default("support/"),
          })
          .prefault({}),
        tagPrefix: z.string().default("v"),
        worktrees: z
          .string()
          .min(1)
          .optional()
          .describe("Folder for worktrees, outside every repo. ~ is your home folder."),
      })
      .prefault({})
      .describe("Branch names, branch prefixes and the tag prefix."),
    github: z
      .strictObject({
        mode: z.enum(["auto", "local-only", "personal", "organization"]).default("auto"),
        owner: z.string().min(1).optional(),
        codeowners: z
          .record(
            z.string().regex(/^[^\s#!]\S*$/, "Use a path without spaces."),
            z.array(owner).min(1),
          )
          .optional()
          .describe('Owners of each path, for example { "*": ["@acme/core"] }.'),
        project: z.int().positive().optional().describe("Number of the GitHub Project board."),
      })
      .prefault({})
      .describe("How this repo uses GitHub."),
    deployments: z
      .record(id, deploymentTarget)
      .default({})
      .describe("Deployment targets, keyed by name."),
    agents: z.array(id).default([]).describe("Agents that work in this repo."),
  })
  .meta({ title: "vk.json", description: "Repo config for @itsaorg/vishwakarma." });

/** Builds the JSON Schema for editors. Fields with a default are optional in it. */
export function buildJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(vkConfigSchema, { io: "input", target: "draft-7" });
  return { $id: SCHEMA_URL, ...schema };
}
