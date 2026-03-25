# Handoff: Align imagegen tools with pixelgen lab interface

## Context

The pixelgen lab (`/Users/kj/dev/lab/experiments/pixel-gen/app.py`) has the optimized, tested generation interface. mythxengine's 3 imagegen tools need to match it.

## What's already aligned

- Steps: 4, CFG: 1.5 (lightning) ✅
- Pixel cleanup: true, upscale: 4x ✅
- Lightning-only quality tier ✅

## What needs updating

### 1. Style presets (prepend to prompt)

Lab has 6 styles that get prepended to the user prompt:

```python
STYLE_PRESETS = {
    "16-bit RPG": "16-bit pixel art, retro RPG style, vibrant colors, fantasy",
    "8-bit NES": "8-bit pixel art, NES retro style, limited palette, nostalgic",
    "32-bit PS1": "32-bit pixel art, PlayStation 1 era, low-poly aesthetic, detailed",
    "Game Boy": "pixel art, Game Boy green monochrome, 4-shade palette, retro handheld",
    "Isometric": "isometric pixel art, detailed tileset style, clean edges, game asset",
    "None": "",
}
```

Tools should default to "16-bit RPG" and prepend the style prefix to the prompt before sending.

### 2. Resolution presets (per tool type)

Lab resolutions:

- Scene: 1024x768
- Portrait: 768x768
- Icon: 512x512
- Wide: 1024x576
- Square: 1024x1024

Map to tools:

- `generate-scene-image.ts` → 1024x768 (Scene)
- `generate-portrait.ts` → 768x768 (Portrait)
- `generate-item-art.ts` → 512x512 (Icon)

Currently all 3 tools likely use the WebSocket default (1024x1024).

### 3. Default negative prompt

Lab's tested negative prompt should be the default in all tools:

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality
```

### 4. Pixel cleanup params

Lab sends `max_colors: 64` and `reduce_palette: true`. Our WebSocket message doesn't forward these to pixelgen. Either:

- Add `maxColors` and `reducePalette` to the WS payload
- Or rely on pixelgen's defaults (which should already be 64/true)

## Files to modify

- `packages/tools/src/imagegen/generate-scene-image.ts`
- `packages/tools/src/imagegen/generate-portrait.ts`
- `packages/tools/src/imagegen/generate-item-art.ts`
- `packages/tools/src/events/emitters.ts` (if adding width/height/negativePrompt to emit payload)
