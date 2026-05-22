---
"@mythxengine/glyphkit": patch
---

Make `framer-motion` a required peer dependency.

In 0.1.0 it was marked optional, but the top-level `dist/index.js` chunk imports `motion` transitively (because `Button`, `Card`, `Dialog`, `Frame`, `Tooltip`, `Skeleton`, `Popover`, `DropdownMenu`, and `Drawer` all bundle their own retro animation). Consumers who didn't install `framer-motion` hit `ERR_MODULE_NOT_FOUND` at import time even when they only used theming or icons.

Reflect reality: framer-motion is required. Install instructions in the README already showed it as a paired install; the peer-dep flag now matches.

If you only want the theme system and never animation, an upcoming release will split the bundle so the top-level chunk is motion-free.
