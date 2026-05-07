import type { PixelThemeConfig, ColorScheme, ColorScale } from "../config/theme-config.js";
import { hexToRgb, formatRgbSpaced } from "./color-converter.js";
import {
  spacing,
  borderWidth,
  pixelShadows,
  fontSizes,
  timingFunctions,
  durations,
} from "../config/pixel-tokens.js";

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
 * Generate base pixel-perfect CSS utilities
 */
export function generateBaseCSS(): string {
  const lines: string[] = [];

  // Spacing utilities
  Object.entries(spacing).forEach(([key, value]) => {
    lines.push(`  --spacing-${key.replace(".", "_")}: ${value};`);
  });

  // Border width utilities
  Object.entries(borderWidth).forEach(([key, value]) => {
    lines.push(`  --border-${key}: ${value};`);
  });

  // Shadow utilities
  Object.entries(pixelShadows).forEach(([key, value]) => {
    lines.push(`  --shadow-${key}: ${value};`);
  });

  // Font size utilities
  Object.entries(fontSizes).forEach(([key, value]) => {
    lines.push(`  --text-${key}: ${value};`);
  });

  // Timing functions
  Object.entries(timingFunctions).forEach(([key, value]) => {
    lines.push(`  --timing-${key}: ${value};`);
  });

  // Durations
  Object.entries(durations).forEach(([key, value]) => {
    lines.push(`  --duration-${key}: ${value};`);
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
 * Generate full stylesheet for a theme
 */
export function generateFullStylesheet(
  theme: PixelThemeConfig,
  colorScheme: ColorScheme = "dark"
): string {
  return `/* ${theme.displayName} Theme - ${theme.genre} genre */
/* Auto-generated by @mythxengine/mythx-theme */

:root {
${generateBaseCSS()}
}

[data-theme="${theme.name}"] {
${generateThemeCSS(theme, colorScheme)}
}

${generateEffectCSS(theme)}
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

  // Theme metadata
  vars["--theme-name"] = theme.name;
  vars["--theme-genre"] = theme.genre;

  return vars;
}
