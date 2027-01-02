---
"@itsaorg/vishwakarma": minor
---

✨ Show CPU, memory and GPU load with vk machine load

- [✨ Added](#-added)

#### ✨ Added

- ✨ `vk machine load` shows processor, memory and each graphics card, also with `--json`
- ✨ Windows reads GPU engine counters without administrator rights and `nvidia-smi` for memory and temperature
- ✨ Linux uses `nvidia-smi` or AMD `gpu_busy_percent`, and macOS uses `ioreg`
- ✨ Values that cannot be read stay `null` with a reason and are never guessed
