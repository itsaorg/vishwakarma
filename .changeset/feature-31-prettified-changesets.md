---
"@itsaorg/vishwakarma": patch
---

🎨 Prettified changesets and changelog

- [✨ Added](#-added)
- [🔧 Changed](#-changed)
- [🐛 Fixed](#-fixed)
- [📌 Good to know](#-good-to-know)
- [🔁 How it works](#-how-it-works)

#### ✨ Added

- 📝 `vk changeset:add` writes an emoji title, a table of contents and a list for each of `--added`, `--changed`, `--fixed`, `--removed` and `--note`.
- 💬 Without options it asks for each part, one point at a time.
- 🗺️ `--diagram-file` adds a Mermaid diagram.

#### 🔧 Changed

- 📖 `vk changeset:version` gives the headings of the changelog an emoji.
- 🚫 A plain changeset is refused by `changeset:add`, shown by `changeset:status`, and stops `changeset:version`. `--allow-plain` goes on.

#### 🐛 Fixed

- 🔗 The tables of contents in the changelog lead to their own section. Before, every one led to the first section of that name.

#### 📌 Good to know

- ⚠️ A script that passes only `--bump` and `--summary` now also needs at least one point.

#### 🔁 How it works

```mermaid
flowchart LR
    A["📝 vk changeset:add"] --> N["Emoji title, contents and lists"]
    N --> C{"Pretty enough?"}
    C -- no --> F["🚫 Stops and says what is missing"]
    C -- yes --> V["🏷️ vk changeset:version"]
    V --> L["📖 CHANGELOG.md with emojis and working links"]
```
