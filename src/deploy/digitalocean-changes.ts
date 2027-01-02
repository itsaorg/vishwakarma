// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from "node:crypto";
import { CliError } from "../cli/cli-error.js";
import type { DeployChanges, DeployJob, DeployTarget } from "../types/index.js";
import { isRecord } from "../util/read-json.js";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME = 32;
/** DigitalOcean keeps this many good deployments for a rollback. */
const MAX_BACK = 10;
/** The parts of an app that are built or started. */
const PARTS = ["services", "static_sites", "workers", "jobs", "functions"] as const;
const HOSTS = ["github", "gitlab", "bitbucket"] as const;
const KEEPS = "Data in databases stays as it is now.";

type Fields = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const asRecord = (value: unknown): Fields => (isRecord(value) ? value : {});
const list = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isRecord) : []);
const partsOf = (spec: Fields): Fields[] => PARTS.flatMap((kind) => list(spec[kind]));

const contextArgs = ({ context }: DeployTarget): string[] =>
  context ? ["--context", context] : [];

/** Runs a command that prints JSON. A failure never shows the output, which may hold values. */
function readJson(job: DeployJob, args: string[]): unknown {
  const output = job.read(["doctl", "apps", ...args, ...contextArgs(job.target)]);
  try {
    return JSON.parse(output);
  } catch {
    throw new CliError(`doctl gave an unknown answer to: doctl apps ${args.join(" ")}`);
  }
}

const appsOf = (job: DeployJob): Fields[] => list(readJson(job, ["list", "--output", "json"]));
const nameOf = ({ spec }: Fields): string => text(asRecord(spec).name);

/** The app of the target, or undefined when there is none yet. */
function findApp(apps: Fields[], { app }: DeployTarget): Fields | undefined {
  const found = apps.filter((item) => item.id === app || nameOf(item) === app);
  if (found.length > 1) {
    throw new CliError(`More than one app is named "${app}". Set "app" to its id.`);
  }
  return found[0];
}

/** An app has one environment, so two names for it would hide that both are the same app. */
function checkOneEnvironment({ target }: DeployJob): void {
  if (target.environments.length > 1) {
    throw new CliError(
      "An app on DigitalOcean is one environment. Write a target for each app in vk.json.",
    );
  }
}

function needsApp(job: DeployJob, apps: Fields[]): { id: string; app: Fields } {
  checkOneEnvironment(job);
  const app = findApp(apps, job.target);
  if (!app) {
    throw new CliError(`DigitalOcean has no app "${job.target.app}".`);
  }
  const id = text(app.id);
  if (!ID.test(id)) {
    throw new CliError("doctl gave an app without an id.");
  }
  return { id, app };
}

/** `owner/repo` of an address, in lower case. */
const repoOf = (address: string): string =>
  /[/:]([^/:]+\/[^/:]+?)(?:\.git)?\/?$/.exec(address)?.[1]?.toLowerCase() ?? "";

/** Short enough for DigitalOcean, and different for each branch. */
function previewName(app: string, branch: string): string {
  const hash = createHash("sha256").update(branch).digest("hex").slice(0, 8);
  return `${app.slice(0, MAX_NAME - hash.length - 1).replace(/-+$/, "")}-${hash}`;
}

/** The spec of a second app that runs the branch, and that touches nothing of the first one. */
function previewSpec(spec: Fields, job: DeployJob, name: string) {
  const inUse = list(spec.databases).filter(
    (item) => item.production === true || item.cluster_name,
  );
  if (inUse.length > 0) {
    throw new CliError(
      `A preview would use the real database ${inUse.map((item) => text(item.name)).join(" and ")}, so vk does not make one.`,
    );
  }
  const copy = structuredClone(spec);
  for (const key of ["domains", "alerts", "vpc", "egress"]) {
    Reflect.deleteProperty(copy, key);
  }
  copy.name = name;
  const repo = repoOf(job.remoteUrl() ?? "");
  const secrets = new Set<string>();
  let isBuilt = false;
  for (const part of [copy, ...partsOf(copy)]) {
    if (Array.isArray(part.envs)) {
      part.envs = list(part.envs).filter((item) => {
        if (item.type === "SECRET") {
          secrets.add(text(item.key));
        }
        return item.type !== "SECRET";
      });
    }
    Reflect.deleteProperty(part, "log_destinations");
    for (const host of HOSTS) {
      const source = part[host];
      if (isRecord(source)) {
        source.deploy_on_push = false;
        if (repo && text(source.repo).toLowerCase() === repo) {
          source.branch = job.branch;
          isBuilt = true;
        }
      }
    }
    if (isRecord(part.git) && repo && repoOf(text(part.git.repo_clone_url)) === repo) {
      part.git.branch = job.branch;
      isBuilt = true;
    }
    if (isRecord(part.image)) {
      Reflect.deleteProperty(part.image, "deploy_on_push");
    }
  }
  if (!isBuilt) {
    throw new CliError("No part of this app is built from this repo, so a branch has no preview.");
  }
  return { copy, secrets: [...secrets].sort() };
}

/** The images of a spec, such as `web v1.2.0`. Null when a part is built from a branch. */
function imagesOf(spec: Fields): string[] | null {
  const parts = partsOf(spec);
  const images = parts.flatMap(({ name, image }) => {
    const { digest, tag } = asRecord(image);
    const version = text(digest) || text(tag);
    return version && version !== "latest" ? [`${text(name)} ${version}`] : [];
  });
  return parts.length > 0 && images.length === parts.length ? images.sort() : null;
}

/** How doctl changes an app on the App Platform. */
export const digitalOceanChanges: DeployChanges = {
  preview(job) {
    const { target, branch, message, label } = job;
    const apps = appsOf(job);
    const { id, app } = needsApp(job, apps);
    if (!branch || !job.isPushed()) {
      throw new CliError("DigitalOcean builds what is on the server. Push this branch first.");
    }
    const spec = asRecord(readJson(job, ["spec", "get", id, "--format", "json"]));
    const name = previewName(nameOf(app), branch);
    const { copy, secrets } = previewSpec(spec, job, name);
    const before = apps.find((item) => nameOf(item) === name);
    const args = before
      ? ["update", text(before.id), "--spec", "-", "--update-sources", "--wait"]
      : ["create", "--spec", "-", "--wait"];
    return {
      plan: before
        ? `build ${message} again in the preview app ${name}`
        : `create the app ${name}, a preview of ${message} for ${label}`,
      notes: [
        ...(before
          ? []
          : ["This costs money each month until you run: vk deploy:preview --remove"]),
        ...(job.hasChanges ? ["Files that are not committed and pushed are not part of it."] : []),
        ...(secrets.length > 0 ? [`The preview has no secrets: ${secrets.join(", ")}`] : []),
      ],
      command: ["doctl", "apps", ...args, ...contextArgs(target)],
      input: JSON.stringify(copy),
      costs: !before,
      isQuiet: true,
      data: { preview: name },
      done() {
        const url = text(appsOf(job).find((item) => nameOf(item) === name)?.live_url) || null;
        return {
          data: { url },
          text: [url ?? `The app ${name} is there, but it has no address yet.`],
        };
      },
    };
  },

  removePreview(job) {
    const apps = appsOf(job);
    const { app } = needsApp(job, apps);
    const name = previewName(nameOf(app), job.branch);
    const found = apps.find((item) => nameOf(item) === name);
    if (!found || !job.branch) {
      throw new CliError(`The branch "${job.branch}" has no preview app.`);
    }
    return {
      plan: `delete the preview app ${name}, with its test databases`,
      notes: ["This cannot be undone. The app that it was made from stays."],
      command: [
        ...(["doctl", "apps", "delete", text(found.id), "--force"] as const),
        ...contextArgs(job.target),
      ],
      data: { preview: name },
      done: () => ({ text: [`Deleted the preview app ${name}.`] }),
    };
  },

  run(job) {
    const { target, label } = job;
    checkOneEnvironment(job);
    const app = findApp(appsOf(job), target);
    if (app) {
      const { id } = needsApp(job, [app]);
      return {
        plan: `deploy ${label} again from its own source`,
        notes: [
          "DigitalOcean builds the branch or the image that the app is set to, not this folder.",
          ...(target.config ? [`Changes in ${target.config} are not part of it.`] : []),
        ],
        command: [
          ...(["doctl", "apps", "create-deployment", id, "--wait"] as const),
          ...contextArgs(target),
        ],
        data: { id, isNew: false },
        done: () => ({ text: [`Deployed ${label}.`] }),
      };
    }
    if (!target.config || ID.test(target.app)) {
      throw new CliError(
        `DigitalOcean has no app "${target.app}", and the target names no spec to create it from.`,
      );
    }
    return {
      plan: `create the app ${target.app} from ${target.config}`,
      notes: ["This costs money each month until the app is deleted."],
      command: [
        ...(["doctl", "apps", "create", "--spec", target.config, "--wait"] as const),
        ...contextArgs(target),
      ],
      costs: true,
      data: { isNew: true },
      done: () => ({ text: [`Created ${label}.`] }),
    };
  },

  rollback(job, to) {
    const { target, label } = job;
    if (to !== undefined && !ID.test(to)) {
      throw new CliError("--to needs the full id of a deployment. See them with: vk deploy:list");
    }
    const { id } = needsApp(job, appsOf(job));
    const specOf = (deployment: string): Fields =>
      asRecord(readJson(job, ["spec", "get", id, "--deployment", deployment, "--format", "json"]));
    const deployments = list(readJson(job, ["list-deployments", id, "--output", "json"])).sort(
      (a, b) => text(b.created_at).localeCompare(text(a.created_at)),
    );
    const current = text(deployments.find(({ phase }) => phase === "ACTIVE")?.id);
    if (!current) {
      throw new CliError(`${label} has no active deployment to go back from.`);
    }
    const now = imagesOf(specOf(current));
    if (!now) {
      throw new CliError(
        "A part of this app is built from a branch or from the tag latest, and doctl cannot build an earlier commit. Revert the commit, or use Rollback on the page Activity of the app.",
      );
    }
    const good = deployments
      .filter(({ phase }) => phase === "SUPERSEDED")
      .map((item) => text(item.id))
      .slice(0, MAX_BACK);
    if (to !== undefined && !good.includes(to)) {
      throw new CliError(`${to} is not one of the last ${String(MAX_BACK)} good deployments.`);
    }
    for (const deployment of to === undefined ? good : [to]) {
      const spec = specOf(deployment);
      const then = imagesOf(spec);
      if (then && then.join() !== now.join()) {
        return {
          plan: `deploy ${then.join(" and ")} again to ${label}, instead of ${now.join(" and ")}`,
          notes: [`The settings of the app go back too. ${KEEPS}`],
          command: [
            ...(["doctl", "apps", "update", id, "--spec", "-", "--wait"] as const),
            ...contextArgs(target),
          ],
          input: JSON.stringify(spec),
          data: { id, from: current, to: deployment, images: then },
          done: () => ({ text: [`${label} runs ${then.join(" and ")} again. ${KEEPS}`] }),
        };
      }
    }
    throw new CliError(`${label} has no earlier deployment with another image.`);
  },
};
