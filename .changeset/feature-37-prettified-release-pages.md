---
"@itsaorg/vishwakarma": patch
---

🚀 Prettified GitHub Release pages

- [✨ Added](#-added)
- [🔧 Changed](#-changed)
- [📌 Good to know](#-good-to-know)
- [🔁 How it works](#-how-it-works)

#### ✨ Added

- 📖 `vk changeset:notes` prints the changelog text of one version, for its GitHub Release page.

#### 🔧 Changed

- 🚀 The release page of `vk` itself shows that text above the list of pull requests.

#### 📌 Good to know

- 🔗 The tables of contents stay out of it, because GitHub cannot link to a heading on a release page.

#### 🔁 How it works

```mermaid
flowchart LR
    C["📖 CHANGELOG.md"] --> N["vk changeset:notes"]
    N --> P["🚀 GitHub Release page"]
    G["Generated list of pull requests"] --> P
```
