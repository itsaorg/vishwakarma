---
"@itsaorg/vishwakarma": minor
---

📁 vk keeps its files in .vishwakarma

- [✨ Added](#-added)
- [🔧 Changed](#-changed)
- [🗑️ Removed](#️-removed)
- [📌 Good to know](#-good-to-know)
- [🔁 How it works](#-how-it-works)

#### ✨ Added

- 🚚 `vk config migrate` moves the config of vk 0.2 to the new place. It has `--dry-run`, and it stops when two configs differ.

#### 🔧 Changed

- 📁 The config is `.vishwakarma/vk.json`. The key in `package.json` is `vishwakarma`.
- 📐 The JSON Schema is `schema/vk.schema.json`.
- 📥 Verified downloads go to `~/.vishwakarma/bin`. `vk machine update` moves the ones in `~/.devenv/bin`.
- 🩺 The check `path:devenv-bin` of `vk doctor` is now `path:vk-bin`.
- 🧩 In the library, `devenvConfigSchema` is now `vkConfigSchema`, and the type `DevenvConfig` is now `VkConfig`.

#### 🗑️ Removed

- 🗑️ `vk alias install` is gone, so `vk` no longer adds a `devenv` command. `vk alias remove` stays, to clean up an old one.

#### 📌 Good to know

- ⚠️ A repo set up with vk 0.2 keeps working with a warning. Run `vk config migrate` in it and commit the change.
- 🔁 vk 0.2 cannot read the new file, so update the version a repo pins before you migrate it.

#### 🔁 How it works

```mermaid
flowchart LR
    O["📁 .devenv/devenv.json"] --> M["🚚 vk config migrate"]
    K["📦 devenv key in package.json"] --> M
    M --> N["✅ .vishwakarma/vk.json"]
    O -. "until then: read, with a warning" .-> V["vk"]
    N --> V
```
