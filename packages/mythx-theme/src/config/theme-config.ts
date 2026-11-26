import { z } from "zod";

/**
 * Color scale with shades from 50 (lightest) to 950 (darkest)
 */
export const ColorScaleSchema = z.object({
  50: z.string().optional(),
  100: z.string().optional(),
  200: z.string().optional(),
  300: z.string().optional(),
  400: z.string().optional(),
  500: z.string(), // Primary shade (required)
  600: z.string().optional(),
  700: z.string().optional(),
  800: z.string().optional(),
  900: z.string().optional(),
  950: z.string().optional(),
});

export type ColorScale = z.infer<typeof ColorScaleSchema>;

/**
 * Genre types for TTRPG themes
 */
export const GenreSchema = z.enum(["fantasy", "scifi", "paranoia", "horror", "dungeon"]);

export type Genre = z.infer<typeof GenreSchema>;

/**
 * Pixel effect types for retro aesthetics
 */
export const PixelEffectSchema = z.enum(["none", "scanlines", "crt-glow", "vignette", "glitch"]);

export type PixelEffect = z.infer<typeof PixelEffectSchema>;

/**
 * Border style types for different genres
 */
export const BorderStyleSchema = z.enum([
  "ornate",
  "tech",
  "clinical",
  "gothic",
  "stone",
  "simple",
]);

export type BorderStyle = z.infer<typeof BorderStyleSchema>;

/**
 * Pixel transition animation types
 */
export const TransitionVariantSchema = z.enum([
  "none",
  "scanline",
  "flash",
  "wipe-left",
  "pixelate",
  "glitch",
]);

export type TransitionVariant = z.infer<typeof TransitionVariantSchema>;

/**
 * Outcome-tier colors — the five-tier resolution vocabulary
 * (critical_success / success / partial / failure / critical_failure)
 * used across TTRPG surfaces (OutcomeBadge, resolution banners, roll
 * feedback). Optional on a preset: when omitted, the generator derives
 * each tier from the preset's status colors (crit-gold ← warning,
 * success ← success, partial ← warning, failure/crit-failure ← error),
 * matching how the app surfaces have always rendered tiers.
 */
export const OutcomeColorsSchema = z.object({
  criticalSuccess: z.string(),
  success: z.string(),
  partial: z.string(),
  failure: z.string(),
  criticalFailure: z.string(),
});

export type OutcomeColors = z.infer<typeof OutcomeColorsSchema>;

/**
 * Per-preset outcome overrides — a partial `OutcomeColors`. Presets pin
 * only the tiers whose derived color fails contrast against the 20%-mix
 * badge background (see `resolveOutcomeColors`); unpinned tiers keep
 * deriving from the status colors. The optional `foreground` block pins
 * the on-tier text color per tier. Strict: unknown keys are rejected.
 */
export const OutcomeColorOverridesSchema = OutcomeColorsSchema.partial()
  .extend({
    /**
     * Per-tier text color for content sitting ON a filled tier color
     * (filled outcome banners). Unpinned tiers derive the highest-contrast
     * candidate among the scheme foreground, scheme background, black and
     * white (see `resolveOutcomeForegroundColors`); a pinned value wins.
     */
    foreground: OutcomeColorsSchema.partial().strict().optional(),
  })
  .strict();

export type OutcomeColorOverrides = z.infer<typeof OutcomeColorOverridesSchema>;

/**
 * Color scheme configuration
 */
export const ColorSchemeColorsSchema = z.object({
  primary: ColorScaleSchema,
  accent: ColorScaleSchema,
  secondary: ColorScaleSchema.optional(),
  success: ColorScaleSchema.optional(),
  error: ColorScaleSchema.optional(),
  warning: ColorScaleSchema.optional(),
  info: ColorScaleSchema.optional(),
  outcome: OutcomeColorOverridesSchema.optional(),
  background: z.object({
    primary: z.string(),
    secondary: z.string().optional(),
    tertiary: z.string().optional(),
  }),
  foreground: z
    .object({
      primary: z.string(),
      secondary: z.string().optional(),
      muted: z.string().optional(),
    })
    .optional(),
  surface: z
    .object({
      primary: z.string(),
      elevated: z.string().optional(),
      overlay: z.string().optional(),
    })
    .optional(),
});

export type ColorSchemeColors = z.infer<typeof ColorSchemeColorsSchema>;

/**
 * Pixel rendering configuration
 */
export const PixelConfigSchema = z.object({
  gridUnit: z.union([z.literal(8), z.literal(16)]).default(8),
  borderWidth: z
    .object({
      thin: z.number().default(1),
      medium: z.number().default(2),
      thick: z.number().default(4),
    })
    .optional(),
  shadows: z
    .object({
      inset: z.string().optional(),
      raised: z.string().optional(),
      glow: z.string().optional(),
    })
    .optional(),
  effects: z.array(PixelEffectSchema).default(["none"]),
  borderStyle: BorderStyleSchema.default("simple"),
});

export type PixelConfig = z.infer<typeof PixelConfigSchema>;

/**
 * Typography configuration
 */
export const TypographyConfigSchema = z.object({
  fontFamily: z.object({
    pixel: z.array(z.string()).default(["Press Start 2P", "monospace"]),
    terminal: z.array(z.string()).optional(),
    body: z.array(z.string()).optional(),
  }),
  fontSizes: z
    .object({
      xs: z.string().optional(),
      sm: z.string().optional(),
      base: z.string().optional(),
      lg: z.string().optional(),
      xl: z.string().optional(),
    })
    .optional(),
});

export type TypographyConfig = z.infer<typeof TypographyConfigSchema>;

/**
 * Animation configuration
 */
export const AnimationConfigSchema = z.object({
  timingFunction: z.string().default("steps(4, end)"),
  duration: z
    .object({
      fast: z.string().default("100ms"),
      normal: z.string().default("200ms"),
      slow: z.string().default("400ms"),
    })
    .optional(),
  transition: TransitionVariantSchema.default("none"),
});

export type AnimationConfig = z.infer<typeof AnimationConfigSchema>;

/**
 * Clearance levels for Paranoia theme
 */
export const ClearanceLevelsSchema = z
  .object({
    infrared: z.string(),
    red: z.string(),
    orange: z.string(),
    yellow: z.string(),
    green: z.string(),
    blue: z.string(),
    indigo: z.string(),
    violet: z.string(),
    ultraviolet: z.string(),
  })
  .optional();

export type ClearanceLevels = z.infer<typeof ClearanceLevelsSchema>;

/**
 * Complete pixel theme configuration
 */
export const PixelThemeConfigSchema = z.object({
  name: z.string(),
  displayName: z.string(),
  genre: GenreSchema,
  colors: z.object({
    dark: ColorSchemeColorsSchema,
    light: ColorSchemeColorsSchema.optional(),
  }),
  pixel: PixelConfigSchema,
  typography: TypographyConfigSchema.optional(),
  animation: AnimationConfigSchema.optional(),
  clearanceLevels: ClearanceLevelsSchema,
});

export type PixelThemeConfig = z.infer<typeof PixelThemeConfigSchema>;

/**
 * Theme preset identifier
 */
export const ThemePresetIdSchema = z.enum([
  "deadband-grim",
  "cassette-retro",
  "cassette-phosphor",
  "kingdom-quest",
  "neon-terminal",
  "alpha-complex",
  "shadow-realm",
  "deep-dungeon",
]);

export type ThemePresetId = z.infer<typeof ThemePresetIdSchema>;

/**
 * Color scheme type
 */
export type ColorScheme = "dark" | "light";
