// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Command } from "commander";
import {
  changesetAdd,
  changesetNotes,
  changesetStatus,
  changesetVersion,
} from "../commands/changeset.js";
import {
  depsChange,
  depsOutdated,
  deprecate,
  packSmoke,
  publish,
  publishedList,
  publishTag,
  reserve,
  trust,
} from "../commands/npm.js";
import type { ChangesetRequest, CliContext, Runner } from "../types/index.js";
import { collect } from "./collect.js";
import { askConfirm, askText } from "./prompts.js";

/** Adds the commands for Changesets. */
function addChangesetCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("changeset:add")
    .option("--bump <kind>", "patch, minor or major")
    .option("--summary <text>", "The title, in one line")
    .option("--added <text>", "Something new. Can be repeated", collect)
    .option("--changed <text>", "Something that works differently. Can be repeated", collect)
    .option("--fixed <text>", "Something that was broken. Can be repeated", collect)
    .option("--removed <text>", "Something that is gone. Can be repeated", collect)
    .option("--note <text>", "Something good to know. Can be repeated", collect)
    .option("--diagram-file <file>", "File with a Mermaid diagram")
    .option("--body-file <file>", "File with the whole text, instead of a summary and points")
    .option("--package <name>", "A package of a workspace. Can be repeated", collect)
    .description("Write a prettified changeset. Without options, it asks")
    .action((request: ChangesetRequest) =>
      run((options) => changesetAdd(request, context, options, askText)),
    );
  program
    .command("changeset:status")
    .description("Show the changesets and the version they lead to")
    .action(() => run((options) => changesetStatus(context, options)));
  program
    .command("changeset:version")
    .option("--allow-plain", "Also use changesets without emojis or lists")
    .description("Turn the changesets into a version, on a release or hotfix branch")
    .action((request: { allowPlain?: boolean }) =>
      run((options) => changesetVersion(request, context, options)),
    );
  program
    .command("changeset:notes")
    .argument("[version]", "The version or tag. Without it: the one in package.json")
    .description("Print the changelog text of one version, for its GitHub Release page")
    .action((version?: string) => run((options) => changesetNotes(version, context, options)));
}

/** Adds the `npm:*` and `changeset:*` commands. */
export function addNpmCommands(program: Command, context: CliContext, run: Runner): void {
  program
    .command("npm:deps:add")
    .argument("<packages...>", "Such as zod or zod@^4")
    .option("-D, --dev", "Only needed for development", false)
    .description("Add dependencies")
    .action((names: string[], request: { dev?: boolean }) =>
      run((options) => depsChange("install", names, request, context, options)),
    );
  program
    .command("npm:deps:remove")
    .argument("<packages...>")
    .description("Remove dependencies")
    .action((names: string[]) =>
      run((options) => depsChange("uninstall", names, {}, context, options)),
    );
  program
    .command("npm:deps:update")
    .argument("[packages...]", "All of them when left out")
    .description("Update dependencies inside their major version")
    .action((names: string[]) =>
      run((options) => depsChange("update", names, {}, context, options)),
    );
  program
    .command("npm:deps:outdated")
    .option("--strict", "Exit with 1 for anything that dependabot.yml does not skip", false)
    .description("List the dependencies that are behind")
    .action((request: { strict?: boolean }) => run(() => depsOutdated(request, context)));
  program
    .command("npm:list-published-versions")
    .argument("[package]", "This package when left out")
    .description("List the versions on npm")
    .action((name?: string) => run(() => publishedList(name, context)));
  program
    .command("npm:resolve-publish-dist-tag")
    .argument("[version]", "The version in package.json when left out")
    .description("Show which npm tag a version would get")
    .action((version?: string) => run(() => publishTag(version, context)));
  program
    .command("npm:pack:smoke")
    .description("Check the files of the package, without publishing it")
    .action(() => run(() => packSmoke(context)));
  program
    .command("npm:publish:worker")
    .description("Publish the version in package.json, if npm does not have it")
    .action(() => run((options) => publish({ build: false }, context, options, askConfirm)));
  program
    .command("npm:release")
    .description("Run the build task, then publish. For a release workflow")
    .action(() => run((options) => publish({ build: true }, context, options, askConfirm)));
  program
    .command("npm:publish:local")
    .description("Reserve the name on npm with an empty version 0.0.0")
    .action(() => run((options) => reserve(context, options, askConfirm)));
  program
    .command("npm:deprecate:reservation")
    .argument("[versions...]", "0.0.0 and 0.0.0-stage when left out")
    .description("Mark the placeholder versions on npm as deprecated")
    .action((versions: string[]) =>
      run((options) => deprecate(versions, context, options, askConfirm)),
    );
  program
    .command("npm:trust")
    .option("--workflow <file>", "The workflow that publishes", "release.yml")
    .description("Let a GitHub workflow publish this package without a token")
    .action((request: { workflow: string }) =>
      run((options) => trust(request, context, options, askConfirm)),
    );
  addChangesetCommands(program, context, run);
}
