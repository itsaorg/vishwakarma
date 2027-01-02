---
"@itsaorg/vishwakarma": minor
---

🚀 Deploy and roll back on DigitalOcean

- [✨ Added](#-added)
- [🔒 Security](#-security)

#### ✨ Added

- ✨ vk deploy:run builds an app on the App Platform again, or creates it from its spec
- ✨ vk deploy:preview creates a test app for a branch, and --remove deletes it
- ✨ vk deploy:rollback deploys the earlier image tag again

#### 🔒 Security

- 🔒 What costs money is said first, and a person confirms it each time. --yes does not replace that, and an agent is refused
- 🔒 A preview never uses a real database, and it does not get the secrets of the app
