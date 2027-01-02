---
"@itsaorg/vishwakarma": minor
---

✨ Read deployments on Cloudflare Workers

- [✨ Added](#-added)

#### ✨ Added

- ✨ `vk.json` supports `deployments` targets (provider, app, optional config path and environments), described in `schema/vk.schema.json`
- ✨ Deployment providers sit behind one `DeployProvider` interface in `src/deploy/providers.ts`, with `cloudflare-workers` as the first provider
- ✨ `vk deploy:init` detects `wrangler.jsonc`, `wrangler.json` or `wrangler.toml` and writes a target into `.vishwakarma/vk.json`
- ✨ `vk deploy:list` and `vk deploy:logs` show apps, versions (with active traffic percentages) and recent logs, also with `--json`, without deploying anything
