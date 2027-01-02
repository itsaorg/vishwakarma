---
"@itsaorg/vishwakarma": minor
---

✨ Read deployments on DigitalOcean App Platform

- [✨ Added](#-added)

#### ✨ Added

- ✨ digitalocean-app-platform provider backed by read-only doctl commands
- ✨ vk deploy:init detects .do/app.yaml, .do/app.yml, app.yaml and app.yml
- ✨ Optional doctl auth context support via target context in vk.json and --context on deploy:init, deploy:list and deploy:logs without switching the active context
- ✨ vk deploy:list and vk deploy:logs resolve app names to UUIDs through doctl apps list --output json when needed
