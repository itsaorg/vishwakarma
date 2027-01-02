// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { deployPreview, deployRollback, deployRun } from "../../src/commands/deploy-change.js";
import { deploySecretSet } from "../../src/commands/deploy-secret.js";
import { answer, FLAGS, removeRepos, startDeploy } from "./deploy-fakes.js";

const ID = "aaaaaaaa-1111-4111-8111-111111111111";
const PREVIEW_ID = "bbbbbbbb-1111-4111-8111-111111111111";
const [NOW, BROKEN, SAME, OLD] = ["1", "2", "3", "4"].map(
  (digit) => `${digit.repeat(8)}-2222-4222-8222-222222222222`,
) as [string, string, string, string];
const TARGET = {
  provider: "digitalocean-app-platform",
  app: "shop",
  config: ".do/app.yaml",
  context: "work",
};
const SPEC = {
  name: "shop",
  domains: [{ domain: "shop.example" }],
  databases: [{ name: "db", engine: "PG" }],
  services: [
    {
      name: "web",
      github: { repo: "Acme/Shop", branch: "main", deploy_on_push: true },
      envs: [
        { key: "MODE", value: "live" },
        { key: "API_KEY", type: "SECRET", value: "EV[1:abc]" },
      ],
    },
    { name: "other", github: { repo: "acme/other", branch: "main", deploy_on_push: true } },
  ],
};
const app = (name: string, id: string) => ({
  id,
  spec: { name },
  live_url: `https://${name}.ondigitalocean.app`,
});
const image = (tag: string) => ({
  name: "shop",
  services: [{ name: "web", image: { registry_type: "DOCR", repository: "web", tag } }],
});
const json = (value: unknown) => ({ stdout: JSON.stringify(value) });

afterEach(removeRepos);

const start = (
  answers: Record<string, unknown>,
  more: Partial<Parameters<typeof startDeploy>[0]> = {},
) =>
  startDeploy({
    target: TARGET,
    ...more,
    answers: Object.fromEntries(
      Object.entries({ "apps list ": [app("shop", ID)], ...answers }).map(([part, value]) => [
        part,
        json(value),
      ]),
    ),
  });

describe("deploying on DigitalOcean", () => {
  it("builds the app again, after a person typed its name", async () => {
    const { context, watched, printed } = start({});
    await deployRun("shop", {}, context, FLAGS, answer("shop"));
    expect(watched).toEqual([`doctl apps create-deployment ${ID} --wait --context work`]);
    expect(printed.err).toMatch(/not this folder/);
    expect(printed.err).toMatch(/\.do\/app\.yaml are not part of it/);
  });

  it("says that a new app costs money, and always asks", async () => {
    const target = { ...TARGET, environments: ["staging"] };
    const { context, watched, printed } = start({ "apps list ": [] }, { target });
    const yes = { ...FLAGS, yes: true };
    const place = { env: "staging" };
    const no = await deployRun("shop", place, context, yes, answer("yes"));
    expect(no.data).toEqual({ changed: false });
    expect(printed.err).toMatch(/costs money each month/);
    await deployRun("shop", place, context, yes, answer("shop"));
    expect(watched).toEqual(["doctl apps create --spec .do/app.yaml --wait --context work"]);
    const agent = { ...context, env: { CLAUDECODE: "1" } };
    await expect(deployRun("shop", place, agent, yes, answer("shop"))).rejects.toThrow(
      /costs money needs a person/,
    );
  });

  it("refuses two environments for one app, and secrets", async () => {
    const two = start({}, { target: { ...TARGET, environments: ["staging", "production"] } });
    await expect(
      deployRun("shop", { env: "staging" }, two.context, FLAGS, answer("shop")),
    ).rejects.toThrow(/one environment/);
    await expect(
      deploySecretSet("KEY", "shop", {}, start({}).context, FLAGS, answer("shop")),
    ).rejects.toThrow(/Use its website/);
  });
});

describe("a preview on DigitalOcean", () => {
  const spec = { "spec get": SPEC };

  it("is a second app that touches nothing of the first one", async () => {
    const { context, asked, sent, printed } = start(spec);
    const result = await deployPreview("shop", {}, context, FLAGS, answer("shop"));
    expect(asked.some((line) => line.includes("apps create --spec - --wait"))).toBe(true);
    expect(printed.err).toMatch(/costs money each month/);
    expect(printed.err).toMatch(/no secrets: API_KEY/);
    const [copy] = sent;
    expect(copy).toMatchObject({
      name: expect.stringMatching(/^shop-[0-9a-f]{8}$/) as string,
      services: [
        {
          github: { branch: "feature/new-cart", deploy_on_push: false },
          envs: [{ key: "MODE", value: "live" }],
        },
        { github: { branch: "main", deploy_on_push: false } },
      ],
    });
    expect(copy).not.toHaveProperty("domains");
    expect(JSON.stringify([result, printed])).not.toContain("EV[");
  });

  it("is built again without new costs, and can be removed", async () => {
    const first = start(spec);
    await deployPreview("shop", {}, first.context, FLAGS, answer("shop"));
    const name = String(first.sent[0]?.name);
    const both = { ...spec, "apps list ": [app("shop", ID), app(name, PREVIEW_ID)] };
    const again = start(both);
    const { data } = await deployPreview("shop", {}, again.context, FLAGS, answer(""));
    expect(data).toMatchObject({ url: `https://${name}.ondigitalocean.app` });
    expect(again.asked.join()).toContain(`apps update ${PREVIEW_ID} --spec - --update-sources`);
    const gone = start(both);
    await deployPreview("shop", { remove: true }, gone.context, FLAGS, answer(""));
    expect(gone.watched).toEqual([`doctl apps delete ${PREVIEW_ID} --force --context work`]);
    await expect(
      deployPreview("shop", { remove: true }, start(spec).context, FLAGS, answer("")),
    ).rejects.toThrow(/has no preview app/);
  });

  it("never uses a real database", async () => {
    const databases = [{ name: "main-db", production: true, cluster_name: "prod" }];
    const { context, sent } = start({ "spec get": { ...SPEC, databases } });
    await expect(deployPreview("shop", {}, context, FLAGS, answer("shop"))).rejects.toThrow(
      /real database main-db/,
    );
    expect(sent).toEqual([]);
  });

  it("needs a pushed branch, and an app that is built from this repo", async () => {
    const local = start(spec, { isPushed: false });
    await expect(deployPreview("shop", {}, local.context, FLAGS, answer("shop"))).rejects.toThrow(
      /Push this branch/,
    );
    const other = start({ "spec get": image("v1") });
    await expect(deployPreview("shop", {}, other.context, FLAGS, answer("shop"))).rejects.toThrow(
      /No part of this app is built from this repo/,
    );
  });
});

describe("a rollback on DigitalOcean", () => {
  const deployments = [
    { id: OLD, phase: "SUPERSEDED", created_at: "2026-01-01T00:00:00Z" },
    { id: NOW, phase: "ACTIVE", created_at: "2026-01-04T00:00:00Z" },
    { id: SAME, phase: "SUPERSEDED", created_at: "2026-01-02T00:00:00Z" },
    { id: BROKEN, phase: "ERROR", created_at: "2026-01-03T00:00:00Z" },
  ];
  const answers = {
    "list-deployments": deployments,
    [`--deployment ${NOW}`]: image("v2"),
    [`--deployment ${SAME}`]: image("v2"),
    [`--deployment ${OLD}`]: image("v1"),
  };

  it("deploys the earlier tag again, and says so", async () => {
    const { context, sent, asked, printed } = start(answers);
    const result = await deployRollback("shop", {}, context, FLAGS, answer("shop"));
    expect(asked.at(-1)).toBe(`doctl apps update ${ID} --spec - --wait --context work`);
    expect(sent).toEqual([image("v1")]);
    expect(printed.err).toMatch(/deploy web v1 again to shop \(production\), instead of web v2/);
    expect(result.text.join()).toMatch(/Data in databases stays/);
  });

  it("takes only a deployment that worked", async () => {
    const to = (deployment: string) =>
      deployRollback("shop", { to: deployment }, start(answers).context, FLAGS, answer("shop"));
    await expect(to("v1")).rejects.toThrow(/full id/);
    await expect(to(BROKEN)).rejects.toThrow(/not one of the last 10 good/);
    await expect(to(SAME)).rejects.toThrow(/no earlier deployment with another image/);
  });

  it("says what to do when the app is built from a branch or from latest", async () => {
    for (const spec of [SPEC, image("latest")]) {
      const { context, sent } = start({ ...answers, [`--deployment ${NOW}`]: spec });
      await expect(deployRollback("shop", {}, context, FLAGS, answer("shop"))).rejects.toThrow(
        /Revert the commit, or use Rollback/,
      );
      expect(sent).toEqual([]);
    }
  });
});
