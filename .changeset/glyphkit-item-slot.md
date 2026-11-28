---
"@mythxengine/glyphkit": minor
---

New `ItemSlot` domain primitive: an inventory slot button whose border and glow carry rarity through theme tokens (common `--foreground-muted`, uncommon `--success`, rare `--info`, epic `--primary`, legendary `--accent`). Sizes `sm`/`md`/`lg`; `selected`, `locked` and `showQuantity` props; all other button attributes pass through and the ref is forwarded to the `<button>`. Hover glow is CSS only, and the surface uses `--border-thick` and `--shadow-inset`. Empty and locked slots are visually distinct and named "Empty slot" / "Locked slot"; an item is named by its name plus quantity (e.g. "Healing potion, 5"). Also exports `ITEM_SLOT_RARITIES`, `ITEM_SLOT_RARITY_TOKENS`, `ITEM_SLOT_RARITY_BORDER_CLASSES` and `itemSlotAccessibleName`.
