---
"@itsaorg/vishwakarma": patch
---

🩹 Give a card back when a claim fails halfway

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 🐛 `vk gh:issue:claim` undoes its comment and the board status when GitHub fails in the middle
- 🐛 A leftover claim comment on a card that is still Ready no longer blocks it: the next claim after ten minutes clears it
