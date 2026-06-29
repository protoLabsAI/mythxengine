import type { PixelThemeConfig } from "../../config/theme-config.js";
import { cassetteColors } from "../../config/color-scales.js";

/**
 * Cassette Retro — "Deadband Phosphor" (green P1 — alternate mood)
 *
 * The classic Nostromo / 5151 green tube: one phosphor hue at many luminances on
 * a green-black void, with amber caution and alarm red as the only off-hue LEDs.
 * Sibling of the amber `cassette-retro` lead.
 */
export const cassettePhosphorTheme: PixelThemeConfig = {
  name: "cassette-phosphor",
  displayName: "Deadband Phosphor",
  genre: "scifi",
  colors: {
    dark: {
      primary: cassetteColors.primary,
      accent: cassetteColors.accent,
      secondary: cassetteColors.secondary,
      success: cassetteColors.success,
      error: cassetteColors.error,
      warning: cassetteColors.warning,
      info: cassetteColors.info,
      background: {
        primary: "#050806",
        secondary: "#0A120C",
        tertiary: "#0F1B12",
      },
      foreground: {
        primary: "#33FF66",
        secondary: "#5A9D6B",
        muted: "#2E6B40",
      },
      surface: {
        primary: "#0A120C",
        elevated: "#0F1B12",
        overlay: "rgba(5, 8, 6, 0.94)",
      },
    },
  },
  pixel: {
    gridUnit: 8,
    borderWidth: {
      thin: 1,
      medium: 2,
      thick: 4,
    },
    shadows: {
      inset: "inset 0 0 6px rgba(51, 255, 102, 0.18)",
      raised: "0 0 8px rgba(51, 255, 102, 0.35), 3px 3px 0 rgba(0, 0, 0, 0.85)",
      glow: "0 0 6px currentColor, 0 0 12px currentColor",
    },
    // Scanlines are OPT-IN (too harsh as a default).
    effects: ["crt-glow", "vignette"],
    borderStyle: "simple",
  },
  typography: {
    fontFamily: {
      pixel: ["VT323", "Courier New", "monospace"],
      terminal: ["VT323", "Courier New", "monospace"],
      body: ["Share Tech Mono", "IBM Plex Mono", "Consolas", "monospace"],
    },
    fontSizes: {
      xs: "10px",
      sm: "14px",
      base: "18px",
      lg: "22px",
      xl: "28px",
    },
  },
  animation: {
    timingFunction: "steps(4, end)",
    duration: {
      fast: "50ms",
      normal: "150ms",
      slow: "300ms",
    },
    transition: "scanline",
  },
  clearanceLevels: undefined,
};
