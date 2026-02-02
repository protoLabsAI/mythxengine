import { z } from "zod";
import type { PixelThemeConfig, ThemePresetId } from "../config/theme-config.js";
import { PixelThemeConfigSchema, ThemePresetIdSchema } from "../config/theme-config.js";

// Import theme presets
import { kingdomQuestTheme } from "./presets/kingdom-quest.theme.js";
import { neonTerminalTheme } from "./presets/neon-terminal.theme.js";
import { alphaComplexTheme } from "./presets/alpha-complex.theme.js";
import { shadowRealmTheme } from "./presets/shadow-realm.theme.js";
import { deepDungeonTheme } from "./presets/deep-dungeon.theme.js";

/**
 * Theme registry schema for validation
 */
export const ThemeRegistrySchema = z.record(
  ThemePresetIdSchema,
  PixelThemeConfigSchema
);

export type ThemeRegistry = z.infer<typeof ThemeRegistrySchema>;

/**
 * Built-in theme registry with all 5 genre presets
 */
export const themeRegistry: Record<ThemePresetId, PixelThemeConfig> = {
  "kingdom-quest": kingdomQuestTheme,
  "neon-terminal": neonTerminalTheme,
  "alpha-complex": alphaComplexTheme,
  "shadow-realm": shadowRealmTheme,
  "deep-dungeon": deepDungeonTheme,
};

/**
 * Validate a theme configuration
 */
export function validateTheme(theme: unknown): PixelThemeConfig {
  return PixelThemeConfigSchema.parse(theme);
}

/**
 * Validate a theme registry
 */
export function validateRegistry(registry: unknown): ThemeRegistry {
  return ThemeRegistrySchema.parse(registry);
}

/**
 * Get a theme by ID with validation
 */
export function getTheme(id: ThemePresetId): PixelThemeConfig {
  const theme = themeRegistry[id];
  if (!theme) {
    throw new Error(`Theme "${id}" not found in registry`);
  }
  return theme;
}

/**
 * Get all available theme IDs
 */
export function getThemeIds(): ThemePresetId[] {
  return Object.keys(themeRegistry) as ThemePresetId[];
}

/**
 * Get theme display info for UI
 */
export function getThemeDisplayInfo(): Array<{
  id: ThemePresetId;
  displayName: string;
  genre: string;
}> {
  return Object.entries(themeRegistry).map(([id, theme]) => ({
    id: id as ThemePresetId,
    displayName: theme.displayName,
    genre: theme.genre,
  }));
}

/**
 * Create a custom theme registry by extending the built-in themes
 */
export function createRegistry(
  customThemes: Partial<Record<ThemePresetId, PixelThemeConfig>>
): Record<ThemePresetId, PixelThemeConfig> {
  return {
    ...themeRegistry,
    ...customThemes,
  };
}
