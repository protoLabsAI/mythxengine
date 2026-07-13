---
"@mythxengine/glyphkit": patch
---

Two consumer-facing fixes: RSC imports and dialog centering under motion.

**`"use client"` preserved in dist (#616).** esbuild strips the directive from module tops during bundling, so Next.js consumers could not import any glyphkit component from a server component — the webpack build failed because dist JS was treated as server code. tsup now re-emits the directive via `banner.js`, which esbuild prepends to every output file (code-split chunks included), so the whole dist graph is marked as a client boundary. The directive is a bare string expression — inert outside RSC bundlers — so node consumers of the generator/icons entries are unaffected. A dist-walk test asserts every emitted `.js` file leads with the directive.

**Dialog/PixelAlert centering no longer fights the motion presets (#617).** Under `GlyphMotionProvider`, the `scale`/`alert` presets animate `transform`, clobbering the stylesheet's `translate(-50%,-50%)` centering — the dialog jumped off-center during enter/exit (and the `alert` preset double-translated on x). Modal surfaces now position without transform entirely: `Dialog` centers with `inset-0` + auto margins (+ `h-fit`), `PixelAlert` with `left/right: 0` + `margin-inline: auto` + `fit-content` width, leaving `transform` free for motion. The `alert` variants no longer bake `x: "-50%"` into their poses (behavioral: consumers who centered a surface with `left: 50%` and relied on that baked offset must switch to inset + auto-margin centering). `Drawer` was audited clean — it anchors with edge utilities and its slide presets rest at x/y 0. Consumer workarounds (e.g. forcing `motion="fade"`) can be removed.
