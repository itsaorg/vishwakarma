// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { agyCli } from "./ai-agents/agy-cli.js";
import { agyDesktop } from "./ai-agents/agy-desktop.js";
import { barbarik } from "./ai-agents/barbarik.js";
import { blender } from "./creative/blender.js";
import { brave } from "./browsers/brave.js";
import { cCpp } from "./runtimes/c-cpp.js";
import { claudeCli } from "./ai-agents/claude-cli.js";
import { claudeDesktop } from "./ai-agents/claude-desktop.js";
import { davinciResolve } from "./creative/davinci-resolve.js";
import { docker } from "./containers/docker.js";
import { dockerCompose } from "./containers/docker-compose.js";
import { dockerDesktop } from "./containers/docker-desktop.js";
import { doctl } from "./cloud/doctl.js";
import { gh } from "./vcs/gh.js";
import { git } from "./vcs/git.js";
import { gitFlow } from "./vcs/git-flow.js";
import { githubDesktop } from "./vcs/github-desktop.js";
import { grokBot } from "./ai-agents/grok-bot.js";
import { grokBuild } from "./ai-agents/grok-build.js";
import { grokDesktop } from "./ai-agents/grok-desktop.js";
import { kaggle } from "./data/kaggle.js";
import { localAudioGen } from "./local-ai/local-audio-gen.js";
import { localImageGen } from "./local-ai/local-image-gen.js";
import { localLlm } from "./local-ai/local-llm.js";
import { localMediaEdit } from "./local-ai/local-media-edit.js";
import { localVideoGen } from "./local-ai/local-video-gen.js";
import { mongodbCompass } from "./dev-apps/mongodb-compass.js";
import { node } from "./runtimes/node.js";
import { postman } from "./dev-apps/postman.js";
import { python } from "./runtimes/python.js";
import { rust } from "./runtimes/rust.js";
import { uv } from "./runtimes/uv.js";
import { vscode } from "./dev-apps/vscode.js";
import { wrangler } from "./cloud/wrangler.js";
import { catalog } from "./apps/catalog.js";
import { vishwakarma } from "./vcs/vishwakarma.js";
import { CliError } from "../cli/cli-error.js";
import type { Installer } from "../types/index.js";

/** Every tool `vk` can install, in the order they run. */
export const INSTALLERS: readonly Installer[] = [
  node,
  git,
  gitFlow,
  gh,
  githubDesktop,
  uv,
  python,
  rust,
  cCpp,
  docker,
  dockerCompose,
  dockerDesktop,
  wrangler,
  doctl,
  claudeCli,
  agyCli,
  grokBuild,
  barbarik,
  claudeDesktop,
  agyDesktop,
  grokBot,
  grokDesktop,
  vscode,
  postman,
  mongodbCompass,
  brave,
  blender,
  davinciResolve,
  kaggle,
  localLlm,
  localImageGen,
  localVideoGen,
  localMediaEdit,
  localAudioGen,
  vishwakarma,
  ...catalog,
];

/** Finds one installer by its id. */
export function getInstaller(id: string): Installer {
  const installer = INSTALLERS.find((item) => item.id === id);
  if (!installer) {
    throw new CliError(
      `There is no installer called "${id}". Known ones: ${INSTALLERS.map((item) => item.id).join(", ")}.`,
    );
  }
  return installer;
}

/** Picks the base set or all tools for developers, plus the ones asked for by id, with what they need first. */
export function selectInstallers(profile: "none" | "base" | "full", ids: string[]): Installer[] {
  const chosen = new Set<Installer>();
  const add = (installer: Installer): void => {
    for (const need of installer.needs ?? []) {
      add(getInstaller(need));
    }
    chosen.add(installer);
  };
  INSTALLERS.filter(
    ({ base, onRequest }) => (profile === "full" && !onRequest) || (profile === "base" && base),
  ).forEach(add);
  ids.map(getInstaller).forEach(add);
  return [...chosen];
}
