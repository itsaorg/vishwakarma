---
"@itsaorg/vishwakarma": minor
---

✨ Let a claim end when its agent is gone

- [✨ Added](#-added)
- [📌 Good to know](#-good-to-know)

#### ✨ Added

- ✨ `vk gh:issue:claim --lease <minutes>` makes a claim that ends unless it is renewed
- ✨ `vk gh:issue:renew` keeps such a claim, and exits with `2` when it no longer counts
- ✨ `vk gh:issue:claim --take-over` claims a card in progress whose lease has ended
- ✨ `vk gh:issue:view` shows the claim with its device, its last sign of life and its end

#### 📌 Good to know

- 📌 A claim without `--lease` never ends, as before
- 🔒 The device in a claim is a random name, so it says nothing about the computer
