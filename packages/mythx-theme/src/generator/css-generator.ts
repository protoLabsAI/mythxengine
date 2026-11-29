import type {
  PixelThemeConfig,
  ColorScheme,
  ColorScale,
  ColorSchemeColors,
  OutcomeColors,
} from "../config/theme-config.js";
import { hexToRgb, rgbToHex, formatRgbSpaced } from "./color-converter.js";
import {
  spacing,
  borderWidth,
  pixelShadows,
  fontSizes,
  timingFunctions,
  durations,
} from "../config/pixel-tokens.js";
import { generateTransitionsStylesheet } from "../transitions/pixel-transitions.js";

/**
 * Resolve the five outcome-tier colors for a color scheme.
 *
 * Presets may pin explicit values per tier via `colors.<scheme>.outcome`
 * (a partial block — pinned tiers win, the rest derive). Built-in presets
 * pin only the tiers whose derived color fails a 3:1 contrast check
 * against the 20%-mix badge background (see outcome-tokens.test.ts).
 * Underived tiers come from the preset's status colors, mirroring how the
 * app surfaces have always painted tiers (OutcomeBadge/OutcomeCard in
 * apps/web):
 *
 * - critical_success → warning (the "crit-gold" treatment), falling back
 *   to accent for a preset with no warning scale
 * - success          → success
 * - partial          → warning (same hue as crit; surfaces distinguish the
 *   two by treatment — filled banner vs. outlined text — not by color)
 * - failure          → error
 * - critical_failure → error
 *
 * Exported so consumers (and tests) can inspect the resolved tier palette
 * without parsing generated CSS.
 */
export function resolveOutcomeColors(colors: ColorSchemeColors): OutcomeColors {
  const warning = colors.warning?.["500"] ?? colors.accent["500"];
  const error = colors.error?.["500"] ?? colors.primary["500"];
  const success = colors.success?.["500"] ?? colors.accent["500"];
  return {
    criticalSuccess: colors.outcome?.criticalSuccess ?? warning,
    success: colors.outcome?.success ?? success,
    partial: colors.outcome?.partial ?? warning,
    failure: colors.outcome?.failure ?? error,
    criticalFailure: colors.outcome?.criticalFailure ?? error,
  };
}

/** CSS custom-property names for the five outcome tiers. */
export const OUTCOME_CSS_VARS = {
  criticalSuccess: "--outcome-critical-success",
  success: "--outcome-success",
  partial: "--outcome-partial",
  failure: "--outcome-failure",
  criticalFailure: "--outcome-critical-failure",
} as const satisfies Record<keyof OutcomeColors, string>;

/**
 * CSS custom-property names for the text color that sits ON a filled
 * outcome-tier color (filled banners). Same keys as `OUTCOME_CSS_VARS`.
 */
export const OUTCOME_FOREGROUND_CSS_VARS = {
  criticalSuccess: "--outcome-critical-success-foreground",
  success: "--outcome-success-foreground",
  partial: "--outcome-partial-foreground",
  failure: "--outcome-failure-foreground",
  criticalFailure: "--outcome-critical-failure-foreground",
} as const satisfies Record<keyof OutcomeColors, string>;

type RgbTuple = [number, number, number];

/** Parse `#rgb` / `#rrggbb`; null for anything else (rgb(), names, …). */
function parseHexColor(value: string): RgbTuple | null {
  const short = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(value);
  if (short) {
    return [
      parseInt(short[1] + short[1], 16),
      parseInt(short[2] + short[2], 16),
      parseInt(short[3] + short[3], 16),
    ];
  }
  const long = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(value);
  if (!long) return null;
  return [parseInt(long[1], 16), parseInt(long[2], 16), parseInt(long[3], 16)];
}

function relativeLuminance([r, g, b]: RgbTuple): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: RgbTuple, b: RgbTuple): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Pick the candidate with the highest WCAG contrast against `tierColor`:
 * the scheme foreground, the scheme background, `#000000`, `#ffffff`
 * (ties keep the earlier candidate, so the preset's own colors are
 * preferred). Because max(contrast vs black, contrast vs white) ≥ 4.58:1
 * for every color, the pick always clears 4.5:1.
 *
 * A tier color that isn't hex (e.g. a user-supplied `rgb()` value) can't
 * be measured here; it falls back to the scheme foreground, else black.
 */
function deriveOnTierForeground(tierColor: string, colors: ColorSchemeColors): string {
  const fallback = colors.foreground?.primary ?? "#000000";
  const tier = parseHexColor(tierColor);
  if (!tier) return fallback;
  const candidates = [
    colors.foreground?.primary,
    colors.background.primary,
    "#000000",
    "#ffffff",
  ].filter((c): c is string => c !== undefined);
  let best = "#000000";
  let bestRatio = -1;
  for (const candidate of candidates) {
    const rgb = parseHexColor(candidate);
    if (!rgb) continue;
    const ratio = contrastRatio(tier, rgb);
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  return best;
}

/** WCAG AA for normal text. */
const TEXT_CONTRAST_AA = 4.5;
/** Target for derived text tokens — a little over AA so rounding can't drop below it. */
const TEXT_CONTRAST_TARGET = 4.6;

/**
 * CSS custom-property names for the text-grade status tokens: the
 * source color made readable as text on `--surface`. Keys name the
 * source token they derive from.
 */
export const TEXT_GRADE_CSS_VARS = {
  error: "--error-text",
  warning: "--warning-text",
  foregroundMuted: "--foreground-muted-text",
} as const;

export type TextGradeTokens = Partial<Record<keyof typeof TEXT_GRADE_CSS_VARS, string>>;

/**
 * Make `source` readable as text on `surface`.
 *
 * - A source already at ≥4.5:1 against the surface is returned unchanged.
 * - Otherwise it is mixed toward white or black — whichever reaches
 *   4.6:1 with the smaller mix (searched in 1% steps). If neither
 *   direction reaches 4.6:1, the endpoint with the higher contrast wins
 *   (max(contrast vs black, contrast vs white) ≥ 4.58:1 for any color,
 *   so the result always clears AA).
 * - Non-hex inputs can't be measured; the source is returned unchanged.
 */
function deriveTextGrade(source: string, surface: string): string {
  const src = parseHexColor(source);
  const bg = parseHexColor(surface);
  if (!src || !bg) return source;
  if (contrastRatio(src, bg) >= TEXT_CONTRAST_AA) return source;

  const toward = (target: RgbTuple): { amount: number; color: RgbTuple } | null => {
    for (let step = 1; step <= 100; step++) {
      const t = step / 100;
      const mixed: RgbTuple = [
        Math.round(src[0] + (target[0] - src[0]) * t),
        Math.round(src[1] + (target[1] - src[1]) * t),
        Math.round(src[2] + (target[2] - src[2]) * t),
      ];
      if (contrastRatio(mixed, bg) >= TEXT_CONTRAST_TARGET) return { amount: t, color: mixed };
    }
    return null;
  };

  const white: RgbTuple = [255, 255, 255];
  const black: RgbTuple = [0, 0, 0];
  const lighter = toward(white);
  const darker = toward(black);
  let picked: RgbTuple;
  if (lighter && darker) picked = lighter.amount <= darker.amount ? lighter.color : darker.color;
  else if (lighter) picked = lighter.color;
  else if (darker) picked = darker.color;
  else picked = contrastRatio(white, bg) >= contrastRatio(black, bg) ? white : black;
  return rgbToHex({ r: picked[0], g: picked[1], b: picked[2] });
}

/**
 * Resolve the text-grade status tokens (`--error-text`, `--warning-text`,
 * `--foreground-muted-text`) against the scheme surface
 * (`surface.primary`, else `background.primary`). A token whose source
 * (`error[500]`, `warning[500]`, `foreground.muted`) is absent is omitted.
 */
export function resolveTextGradeColors(colors: ColorSchemeColors): TextGradeTokens {
  const surface = colors.surface?.primary ?? colors.background.primary;
  const out: TextGradeTokens = {};
  const error = colors.error?.["500"];
  const warning = colors.warning?.["500"];
  const muted = colors.foreground?.muted;
  if (error) out.error = deriveTextGrade(error, surface);
  if (warning) out.warning = deriveTextGrade(warning, surface);
  if (muted) out.foregroundMuted = deriveTextGrade(muted, surface);
  return out;
}

/**
 * Resolve the text color for content on each filled outcome-tier color.
 * An explicit `colors.<scheme>.outcome.foreground.<tier>` wins; otherwise
 * the highest-contrast candidate is derived against the resolved tier
 * color (see `deriveOnTierForeground`).
 */
export function resolveOutcomeForegroundColors(colors: ColorSchemeColors): OutcomeColors {
  const tiers = resolveOutcomeColors(colors);
  const pinned = colors.outcome?.foreground;
  const pick = (tier: keyof OutcomeColors) =>
    pinned?.[tier] ?? deriveOnTierForeground(tiers[tier], colors);
  return {
    criticalSuccess: pick("criticalSuccess"),
    success: pick("success"),
    partial: pick("partial"),
    failure: pick("failure"),
    criticalFailure: pick("criticalFailure"),
  };
}

/**
 * Generate CSS custom properties from a theme config
 */
export function generateThemeCSS(
  theme: PixelThemeConfig,
  colorScheme: ColorScheme = "dark"
): string {
  const colors =
    colorScheme === "dark" ? theme.colors.dark : (theme.colors.light ?? theme.colors.dark);
  const lines: string[] = [];

  // Color scales
  const addColorScale = (name: string, scale: ColorScale) => {
    Object.entries(scale).forEach(([shade, value]) => {
      if (value) {
        lines.push(`  --color-${name}-${shade}: ${value};`);
        // Also add RGB version for alpha compositing
        try {
          const rgb = hexToRgb(value);
          lines.push(`  --color-${name}-${shade}-rgb: ${formatRgbSpaced(rgb)};`);
        } catch {
          // Skip if hex parsing fails
        }
      }
    });
  };

  // Primary colors
  addColorScale("primary", colors.primary);
  addColorScale("accent", colors.accent);

  if (colors.secondary) addColorScale("secondary", colors.secondary);
  if (colors.success) addColorScale("success", colors.success);
  if (colors.error) addColorScale("error", colors.error);
  if (colors.warning) addColorScale("warning", colors.warning);
  if (colors.info) addColorScale("info", colors.info);

  // Background colors
  lines.push(`  --background-primary: ${colors.background.primary};`);
  try {
    const bgRgb = hexToRgb(colors.background.primary);
    lines.push(`  --background-primary-rgb: ${formatRgbSpaced(bgRgb)};`);
  } catch {
    // Skip if hex parsing fails
  }

  if (colors.background.secondary) {
    lines.push(`  --background-secondary: ${colors.background.secondary};`);
  }
  if (colors.background.tertiary) {
    lines.push(`  --background-tertiary: ${colors.background.tertiary};`);
  }

  // Foreground colors
  if (colors.foreground) {
    lines.push(`  --foreground-primary: ${colors.foreground.primary};`);
    if (colors.foreground.secondary) {
      lines.push(`  --foreground-secondary: ${colors.foreground.secondary};`);
    }
    if (colors.foreground.muted) {
      lines.push(`  --foreground-muted: ${colors.foreground.muted};`);
    }
  }

  // Surface colors
  if (colors.surface) {
    lines.push(`  --surface-primary: ${colors.surface.primary};`);
    if (colors.surface.elevated) {
      lines.push(`  --surface-elevated: ${colors.surface.elevated};`);
    }
    if (colors.surface.overlay) {
      lines.push(`  --surface-overlay: ${colors.surface.overlay};`);
    }
  }

  // Singular aliases — must match the generateCSSVariables runtime
  // path below. Components consume `var(--primary)`, `var(--surface)`,
  // etc. far more than the indexed forms; without these emissions
  // anything reading via `generateFullStylesheet()` (e.g. SSR'd
  // stylesheets, Storybook themes) would render with theme-toggle
  // visibly broken even after the runtime fix landed.
  lines.push(`  --primary: ${colors.primary["500"]};`);
  lines.push(`  --accent: ${colors.accent["500"]};`);
  lines.push(`  --background: ${colors.background.primary};`);
  if (colors.foreground) {
    lines.push(`  --foreground: ${colors.foreground.primary};`);
  }
  if (colors.surface) {
    lines.push(`  --surface: ${colors.surface.primary};`);
  }
  if (colors.error) {
    lines.push(`  --error: ${colors.error["500"]};`);
    lines.push(`  --destructive: ${colors.error["500"]};`);
  }
  if (colors.success) lines.push(`  --success: ${colors.success["500"]};`);
  if (colors.warning) lines.push(`  --warning: ${colors.warning["500"]};`);
  if (colors.info) lines.push(`  --info: ${colors.info["500"]};`);

  // Text-grade status tokens — the status color made readable as text on
  // --surface (≥4.5:1). The base tokens above stay as fill/border colors.
  const textGrade = resolveTextGradeColors(colors);
  (Object.keys(TEXT_GRADE_CSS_VARS) as Array<keyof typeof TEXT_GRADE_CSS_VARS>).forEach((key) => {
    const value = textGrade[key];
    if (value) lines.push(`  ${TEXT_GRADE_CSS_VARS[key]}: ${value};`);
  });

  // Outcome-tier tokens (five-tier resolution vocabulary). Always emitted:
  // explicit per-preset values when configured, otherwise derived from the
  // status colors above — see resolveOutcomeColors().
  const outcome = resolveOutcomeColors(colors);
  const outcomeForeground = resolveOutcomeForegroundColors(colors);
  (Object.keys(OUTCOME_CSS_VARS) as Array<keyof OutcomeColors>).forEach((tier) => {
    lines.push(`  ${OUTCOME_CSS_VARS[tier]}: ${outcome[tier]};`);
    lines.push(`  ${OUTCOME_FOREGROUND_CSS_VARS[tier]}: ${outcomeForeground[tier]};`);
  });

  // Clearance levels (for Paranoia)
  if (theme.clearanceLevels) {
    Object.entries(theme.clearanceLevels).forEach(([level, color]) => {
      lines.push(`  --clearance-${level}: ${color};`);
    });
  }

  // Pixel configuration
  lines.push(`  --grid-unit: ${theme.pixel.gridUnit}px;`);

  // Border widths
  if (theme.pixel.borderWidth) {
    lines.push(`  --border-thin: ${theme.pixel.borderWidth.thin}px;`);
    lines.push(`  --border-medium: ${theme.pixel.borderWidth.medium}px;`);
    lines.push(`  --border-thick: ${theme.pixel.borderWidth.thick}px;`);
  }

  // Shadows
  if (theme.pixel.shadows) {
    if (theme.pixel.shadows.inset) {
      lines.push(`  --shadow-inset: ${theme.pixel.shadows.inset};`);
    }
    if (theme.pixel.shadows.raised) {
      lines.push(`  --shadow-raised: ${theme.pixel.shadows.raised};`);
    }
    if (theme.pixel.shadows.glow) {
      lines.push(`  --shadow-glow: ${theme.pixel.shadows.glow};`);
    }
  }

  // Typography
  if (theme.typography) {
    lines.push(
      `  --font-pixel: ${theme.typography.fontFamily.pixel.map((f) => (f.includes(" ") ? `"${f}"` : f)).join(", ")};`
    );
    if (theme.typography.fontFamily.terminal) {
      lines.push(
        `  --font-terminal: ${theme.typography.fontFamily.terminal.map((f) => (f.includes(" ") ? `"${f}"` : f)).join(", ")};`
      );
    }
    if (theme.typography.fontFamily.body) {
      lines.push(
        `  --font-body: ${theme.typography.fontFamily.body.map((f) => (f.includes(" ") ? `"${f}"` : f)).join(", ")};`
      );
    }
  }

  // Animation
  if (theme.animation) {
    lines.push(`  --timing-function: ${theme.animation.timingFunction};`);
    if (theme.animation.duration) {
      lines.push(`  --duration-fast: ${theme.animation.duration.fast};`);
      lines.push(`  --duration-normal: ${theme.animation.duration.normal};`);
      lines.push(`  --duration-slow: ${theme.animation.duration.slow};`);
    }
  }

  // Theme metadata
  lines.push(`  --theme-name: "${theme.name}";`);
  lines.push(`  --theme-genre: "${theme.genre}";`);

  return lines.join("\n");
}

/**
 * Normalize a JS-idiomatic token key (`camelCase`, `"0.5"`, `"2xl"`) into a
 * kebab-case CSS-var fragment (`camel-case`, `0_5`, `2xl`).
 *
 * - camelCase → kebab-case (`neonGlow` → `neon-glow`, `verySlow` → `very-slow`)
 * - fractional decimal keys → underscore (`0.5` → `0_5`) — CSS identifiers
 *   can't include a literal `.`, and `_` reads better than escape sequences
 * - everything else passes through unchanged
 */
function tokenKeyToCSS(key: string): string {
  return key
    .replace(/\./g, "_")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase();
}

/**
 * Generate base pixel-perfect CSS utilities
 */
export function generateBaseCSS(): string {
  const lines: string[] = [];

  // Spacing utilities
  Object.entries(spacing).forEach(([key, value]) => {
    lines.push(`  --spacing-${tokenKeyToCSS(key)}: ${value};`);
  });

  // Border width utilities
  Object.entries(borderWidth).forEach(([key, value]) => {
    lines.push(`  --border-${tokenKeyToCSS(key)}: ${value};`);
  });

  // Shadow utilities
  Object.entries(pixelShadows).forEach(([key, value]) => {
    lines.push(`  --shadow-${tokenKeyToCSS(key)}: ${value};`);
  });

  // Font size utilities
  Object.entries(fontSizes).forEach(([key, value]) => {
    lines.push(`  --text-${tokenKeyToCSS(key)}: ${value};`);
  });

  // Timing functions
  Object.entries(timingFunctions).forEach(([key, value]) => {
    lines.push(`  --timing-${tokenKeyToCSS(key)}: ${value};`);
  });

  // Durations
  Object.entries(durations).forEach(([key, value]) => {
    lines.push(`  --duration-${tokenKeyToCSS(key)}: ${value};`);
  });

  return lines.join("\n");
}

/**
 * Generate effect CSS for a theme
 */
export function generateEffectCSS(theme: PixelThemeConfig): string {
  const lines: string[] = [];
  const effects = theme.pixel.effects;

  if (effects.includes("scanlines")) {
    lines.push(`
.effect-scanlines::after {
  content: "";
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    0deg,
    rgba(0, 0, 0, 0.15),
    rgba(0, 0, 0, 0.15) 1px,
    transparent 1px,
    transparent 2px
  );
  pointer-events: none;
  z-index: 100;
}`);
  }

  if (effects.includes("crt-glow")) {
    lines.push(`
.effect-crt {
  text-shadow: 0 0 2px currentColor;
}

.effect-crt-strong {
  text-shadow: 0 0 4px currentColor, 0 0 8px currentColor;
}`);
  }

  if (effects.includes("vignette")) {
    lines.push(`
.effect-vignette::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse at center,
    transparent 50%,
    rgba(0, 0, 0, 0.5) 100%
  );
  pointer-events: none;
  z-index: 99;
}`);
  }

  if (effects.includes("glitch")) {
    lines.push(`
@keyframes glitch {
  0% { transform: translate(0); }
  20% { transform: translate(-2px, 2px); }
  40% { transform: translate(-2px, -2px); }
  60% { transform: translate(2px, 2px); }
  80% { transform: translate(2px, -2px); }
  100% { transform: translate(0); }
}

.effect-glitch {
  animation: glitch 0.3s steps(2, end) infinite;
}

.effect-glitch-hover:hover {
  animation: glitch 0.3s steps(2, end);
}`);
  }

  return lines.join("\n");
}

/**
 * Generate theme-independent utility CSS — pixel borders, shadows, font
 * helpers, accessibility primitives, and all five genre effect classes.
 *
 * Theme-independent: every utility reads from CSS custom properties that
 * `ThemeProvider` (or `generateThemeCSS`) emits. Ships once per app, not
 * per-theme.
 */
export function generateUtilityCSS(): string {
  return `/* Pixel borders */
.border-pixel {
  border-width: var(--border-medium, 2px);
  border-style: solid;
}
.border-pixel-thin {
  border-width: var(--border-thin, 1px);
  border-style: solid;
}
.border-pixel-thick {
  border-width: var(--border-thick, 4px);
  border-style: solid;
}
.border-pixel-chunky {
  border-width: var(--border-chunky, 8px);
  border-style: solid;
}

/* Pixel shadows */
.shadow-pixel-inset { box-shadow: var(--shadow-inset); }
.shadow-pixel-raised { box-shadow: var(--shadow-raised); }
.shadow-pixel-hard { box-shadow: var(--shadow-hard); }
.shadow-pixel-glow { box-shadow: var(--shadow-glow); }
.shadow-pixel-neon { box-shadow: var(--shadow-neon); }

/* Font helpers */
.font-pixel { font-family: var(--font-pixel); }
.font-terminal { font-family: var(--font-terminal); }
.text-pixel {
  font-family: var(--font-pixel);
  -webkit-font-smoothing: none;
  -moz-osx-font-smoothing: unset;
  image-rendering: pixelated;
}

/* Genre effect bases — paired with .effect-{name} blocks from
 * generateEffectCSS(theme). Positioning anchors live here so consumers
 * can adopt the effect on any element without per-theme wiring. */
.effect-scanlines { position: relative; }
.effect-vignette { position: relative; }
.effect-glow {
  box-shadow:
    0 0 8px currentColor,
    0 0 16px currentColor;
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .effect-glitch,
  .effect-glitch-hover:hover {
    animation: none !important;
  }
}

/* Focus-visible */
:focus-visible {
  outline: 2px solid var(--accent, #d4a72c);
  outline-offset: 2px;
}
:focus:not(:focus-visible) {
  outline: none;
}

/* Skeleton placeholder shimmer — stepped pulse to match the retro aesthetic */
@keyframes glyphkit-skeleton-pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}

/* ── Pixel animation utilities ──────────────────────────────────────
 * Stepped micro-animations, ported from apps/web/src/app/globals.css
 * ("Pixel Animation Utilities") so app stylesheets can eventually drop
 * their local copies. Class + keyframe names intentionally identical. */

/* Stepped pulse animation for loading states */
@keyframes pixel-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
.animate-pixel-pulse { animation: pixel-pulse 1s steps(4, end) infinite; }

/* Stepped bounce animation for attention */
@keyframes pixel-bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
.animate-pixel-bounce { animation: pixel-bounce 0.5s steps(4, end) infinite; }

/* Stepped blink for cursors/indicators */
@keyframes pixel-blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}
.animate-pixel-blink { animation: pixel-blink 1s steps(2, end) infinite; }

/* Stepped spin for loading */
@keyframes pixel-spin {
  0% { transform: rotate(0deg); }
  25% { transform: rotate(90deg); }
  50% { transform: rotate(180deg); }
  75% { transform: rotate(270deg); }
  100% { transform: rotate(360deg); }
}
.animate-pixel-spin { animation: pixel-spin 1s steps(4, end) infinite; }

/* Stepped fade in */
@keyframes pixel-fade-in {
  0% { opacity: 0; }
  25% { opacity: 0.33; }
  50% { opacity: 0.66; }
  100% { opacity: 1; }
}
.animate-pixel-fade-in { animation: pixel-fade-in 200ms steps(4, end) forwards; }

/* Stepped scale pop for selections */
@keyframes pixel-pop {
  0% { transform: scale(1); }
  50% { transform: scale(1.1); }
  100% { transform: scale(1); }
}
.animate-pixel-pop { animation: pixel-pop 200ms steps(4, end); }

/* Indeterminate progress sweep — the 40%-wide fill marches across the
 * track in steps. Translation is in the fill's own width units: -100%
 * starts fully off the left edge, 300% exits fully off the right. */
@keyframes glyphkit-progress-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}
`;
}

/**
 * Generate full stylesheet for a theme
 */
export function generateFullStylesheet(
  theme: PixelThemeConfig,
  colorScheme: ColorScheme = "dark"
): string {
  return `/* ${theme.displayName} Theme - ${theme.genre} genre */
/* Auto-generated by @mythxengine/glyphkit */

:root {
${generateBaseCSS()}
}

[data-theme="${theme.name}"] {
${generateThemeCSS(theme, colorScheme)}
}

${generateUtilityCSS()}
${generateEffectCSS(theme)}
${generateTransitionsStylesheet()}
`;
}

/**
 * Generate CSS variables object for inline styles
 */
export function generateCSSVariables(
  theme: PixelThemeConfig,
  colorScheme: ColorScheme = "dark"
): Record<string, string> {
  const colors =
    colorScheme === "dark" ? theme.colors.dark : (theme.colors.light ?? theme.colors.dark);
  const vars: Record<string, string> = {};

  // Add color scales
  const addColorScale = (name: string, scale: ColorScale) => {
    Object.entries(scale).forEach(([shade, value]) => {
      if (value) {
        vars[`--color-${name}-${shade}`] = value;
      }
    });
  };

  addColorScale("primary", colors.primary);
  addColorScale("accent", colors.accent);

  if (colors.secondary) addColorScale("secondary", colors.secondary);
  if (colors.success) addColorScale("success", colors.success);
  if (colors.error) addColorScale("error", colors.error);
  if (colors.warning) addColorScale("warning", colors.warning);
  if (colors.info) addColorScale("info", colors.info);

  // Indexed aliases for the foreground/surface scales — kept in sync
  // with the line-based output path above so consumers that reach
  // for `var(--surface-elevated)` etc. still resolve.
  vars["--background-primary"] = colors.background.primary;
  if (colors.background.secondary) vars["--background-secondary"] = colors.background.secondary;
  if (colors.background.tertiary) vars["--background-tertiary"] = colors.background.tertiary;
  if (colors.foreground) {
    vars["--foreground-primary"] = colors.foreground.primary;
    if (colors.foreground.secondary) vars["--foreground-secondary"] = colors.foreground.secondary;
    if (colors.foreground.muted) vars["--foreground-muted"] = colors.foreground.muted;
  }
  if (colors.surface) {
    vars["--surface-primary"] = colors.surface.primary;
    if (colors.surface.elevated) vars["--surface-elevated"] = colors.surface.elevated;
    if (colors.surface.overlay) vars["--surface-overlay"] = colors.surface.overlay;
  }

  // ─── Singular aliases ─────────────────────────────────────────────
  //
  // Components consume these forms (`var(--primary)`, `var(--surface)`,
  // `var(--foreground)`, etc.) far more than the indexed
  // `var(--color-primary-500)` form. Without these emissions, theme
  // toggle was a no-op visually — `globals.css` defined static
  // defaults for the singular vars and the runtime never overwrote
  // them. See docs/audits/ui-consistency-audit.md §6.
  //
  // Convention: singular = the 500 shade of the matching scale, or
  // the canonical entry of the surface/foreground/background blocks.
  // Static fallbacks in `globals.css` should be deleted (or kept only
  // as a first-paint SSR shim aligned with the configured default
  // theme — currently shadow-realm).
  vars["--primary"] = colors.primary["500"];
  vars["--accent"] = colors.accent["500"];
  vars["--background"] = colors.background.primary;
  if (colors.foreground) {
    vars["--foreground"] = colors.foreground.primary;
  }
  if (colors.surface) {
    vars["--surface"] = colors.surface.primary;
  }
  // `--destructive` is the legacy alias most components use; alias it
  // and `--error` to the same scale so consumers don't have to know
  // which one is canonical.
  if (colors.error) {
    vars["--error"] = colors.error["500"];
    vars["--destructive"] = colors.error["500"];
  }
  if (colors.success) vars["--success"] = colors.success["500"];
  if (colors.warning) vars["--warning"] = colors.warning["500"];
  if (colors.info) vars["--info"] = colors.info["500"];

  // Text-grade status tokens — kept in sync with the line-based path above.
  const textGrade = resolveTextGradeColors(colors);
  (Object.keys(TEXT_GRADE_CSS_VARS) as Array<keyof typeof TEXT_GRADE_CSS_VARS>).forEach((key) => {
    const value = textGrade[key];
    if (value) vars[TEXT_GRADE_CSS_VARS[key]] = value;
  });

  // Outcome-tier tokens — kept in sync with the line-based path above.
  const outcome = resolveOutcomeColors(colors);
  const outcomeForeground = resolveOutcomeForegroundColors(colors);
  (Object.keys(OUTCOME_CSS_VARS) as Array<keyof OutcomeColors>).forEach((tier) => {
    vars[OUTCOME_CSS_VARS[tier]] = outcome[tier];
    vars[OUTCOME_FOREGROUND_CSS_VARS[tier]] = outcomeForeground[tier];
  });

  // Theme metadata
  vars["--theme-name"] = theme.name;
  vars["--theme-genre"] = theme.genre;

  return vars;
}
