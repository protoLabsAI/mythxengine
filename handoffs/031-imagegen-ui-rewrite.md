# Handoff: Rewrite Image Gen UI to match pixelgen lab

## Context

The `/image-gen` page needs a full rewrite to match the Gradio lab interface at `/Users/kj/dev/lab/experiments/pixel-gen/app.py`, styled with GlyphKit pixel aesthetics.

**Current state:** Page exists at `apps/web/src/app/(frontend)/image-gen/` with `ImageGenCompact.tsx` — stale presets (fast/standard/highest), LoRA-based styles (dead after pixelgen migration), no style/resolution presets from lab. Generate button spins forever because backend may not be connected.

**Target state:** Lab-equivalent controls with GlyphKit styling. Two-column layout: controls left, image preview right.

## Backend connection

The `useImageGen` hook connects via WebSocket to the imagegen Python service. Check:

1. Is the imagegen service running? (`services/imagegen/`)
2. Is `PIXELGEN_URL` set in the service's environment?
3. Is the WebSocket URL correct? (default: `ws://localhost:3000/ws/service/imagegen`)

The hook is at `apps/web/src/hooks/useImageGen.ts`. If connection fails, generate button should be disabled with a clear error message instead of spinning.

## UI Layout (from lab screenshot)

```
+---------------------------+----------------------------+
|  PROMPT (textarea, 3 rows)|  IMAGE PREVIEW             |
|                           |  (fills right column)      |
|  STYLE PRESET (dropdown)  |                            |
|  - 16-bit RPG             |  Raw output + Cleaned      |
|  - 8-bit NES              |  (or single preview)       |
|  - 32-bit PS1             |                            |
|  - Game Boy               +----------------------------+
|  - Isometric              |  GENERATION INFO           |
|  - None                   |  Seed, Steps, CFG, etc.    |
|                           |                            |
|  QUALITY (dropdown)       |                            |
|  - Lightning (4 steps)    |                            |
|                           |                            |
|  RESOLUTION (dropdown)    |                            |
|  - Scene (1024x768)       |                            |
|  - Portrait (768x768)     |                            |
|  - Icon (512x512)         |                            |
|  - Wide (1024x576)        |                            |
|  - Square (1024x1024)     |                            |
|                           |                            |
|  SEED [ input ] [✓] Rand  |                            |
|                           |                            |
|  NEGATIVE PROMPT          |                            |
|  (textarea, default shown)|                            |
|                           |                            |
|  PIXEL CLEANUP            |                            |
|  [✓] Enable cleanup       |                            |
|  [✓] Reduce palette       |                            |
|  Max colors [slider 4-128]|                            |
|  Upscale    [slider 1-8]  |                            |
|                           |                            |
|  [    GENERATE    ]       |                            |
+---------------------------+----------------------------+
```

## Presets (from lab)

Style:

```typescript
const STYLE_PRESETS = {
  "16-bit RPG": "16-bit pixel art, retro RPG style, vibrant colors",
  "8-bit NES": "8-bit pixel art, NES retro style, limited palette, nostalgic",
  "32-bit PS1": "32-bit pixel art, PlayStation 1 era, low-poly aesthetic, detailed",
  "Game Boy": "pixel art, Game Boy green monochrome, 4-shade palette, retro handheld",
  Isometric: "isometric pixel art, detailed tileset style, clean edges, game asset",
  None: "",
};
```

Quality (lightning only after migration):

```typescript
const QUALITY_PRESETS = {
  "Lightning (4 steps)": { steps: 4, cfg: 1.5 },
};
```

Resolution:

```typescript
const RESOLUTION_PRESETS = {
  "Scene (1024x768)": { width: 1024, height: 768 },
  "Portrait (768x768)": { width: 768, height: 768 },
  "Icon (512x512)": { width: 512, height: 512 },
  "Wide (1024x576)": { width: 1024, height: 576 },
  "Square (1024x1024)": { width: 1024, height: 1024 },
};
```

Default negative prompt:

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality
```

Pixel cleanup defaults: enable=true, reduce_palette=true, max_colors=64, upscale=4

## Files to modify

- `apps/web/src/components/imagegen/ImageGenCompact.tsx` — full rewrite
- `apps/web/src/app/(frontend)/image-gen/ImageGenClient.tsx` — may need layout changes
- `apps/web/src/hooks/useImageGen.ts` — check connection error handling

## GlyphKit styling notes

- Use `PixelWindow`, `pixelSurface` for containers
- `font-pixel text-[8px] uppercase` for labels
- `Select variant="pixel"` for dropdowns
- `PixelSlider` for sliders (max colors, upscale)
- `Textarea variant="pixel"` for prompt input
- `Button variant="pixel"` for generate
- CSS vars: `var(--surface)`, `var(--primary)`, `var(--accent)`, `var(--foreground-muted)`
- No border-radius (pixel aesthetic)
- Connection status dot (green/red) in header
