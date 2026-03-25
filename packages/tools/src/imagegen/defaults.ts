/**
 * Shared defaults for image generation tools.
 * Aligned with pixelgen lab optimized settings.
 */

/** Default negative prompt — tested for pixel art quality with Lightning LoRA */
export const DEFAULT_NEGATIVE_PROMPT =
  "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, " +
  "noise, grain, watermark, text, signature, low quality";

/** Style presets — prepended to user prompt */
export const STYLE_PRESETS: Record<string, string> = {
  "16-bit RPG": "16-bit pixel art, retro RPG style, vibrant colors, fantasy",
  "8-bit NES": "8-bit pixel art, NES retro style, limited palette, nostalgic",
  "32-bit PS1": "32-bit pixel art, PlayStation 1 era, low-poly aesthetic, detailed",
  "Game Boy": "pixel art, Game Boy green monochrome, 4-shade palette, retro handheld",
  Isometric: "isometric pixel art, detailed tileset style, clean edges, game asset",
  None: "",
};

/** Default style when none specified */
export const DEFAULT_STYLE = "16-bit RPG";

/** Resolution presets by image role */
export const RESOLUTION_PRESETS = {
  scene: { width: 1024, height: 768 },
  portrait: { width: 768, height: 768 },
  icon: { width: 512, height: 512 },
  wide: { width: 1024, height: 576 },
  square: { width: 1024, height: 1024 },
} as const;

/** Resolve a style string to its prompt prefix */
export function resolveStylePrefix(style?: string): string {
  if (!style) return STYLE_PRESETS[DEFAULT_STYLE];
  // Check if it's a preset name
  if (style in STYLE_PRESETS) return STYLE_PRESETS[style];
  // Otherwise treat it as a custom style string
  return style;
}
