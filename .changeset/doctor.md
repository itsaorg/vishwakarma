---
"@itsaorg/vishwakarma": minor
---

🩺 Provisioner, PATH handling, hardware profile and vk doctor

- [What is new](#what-is-new)
- [How a tool is provisioned](#how-a-tool-is-provisioned)

#### What is new

- `vk doctor` checks the machine and the repo, and gives a fix for each problem. With `--json` it also returns the hardware profile.
- The provisioner picks the native package manager first, and a download with a checked SHA-256 second.
- A vendor install script runs only from the vendor's own domains, after it is shown.
- PATH changes touch the user PATH and one shell profile line, never the system PATH.

#### How a tool is provisioned

```mermaid
flowchart LR
    T["Tool"] --> M{"Does a package manager have it?"}
    M -- yes --> I["Install it"]
    M -- no --> D["Download, check SHA-256"]
    D --> B["~/.devenv/bin"]
```
