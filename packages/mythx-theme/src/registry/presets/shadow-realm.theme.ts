import type { PixelThemeConfig } from "../../config/theme-config.js";
import { horrorColors } from "../../config/color-scales.js";

/**
 * Shadow Realm - Horror Theme
 *
 * Gothic horror with blood crimsons and sickly greens.
 * Dark vignette effect, heavy borders, and oppressive atmosphere.
 */
export const shadowRealmTheme: PixelThemeConfig = {
  name: "shadow-realm",
  displayName: "Shadow Realm",
  genre: "horror",
  colors: {
    dark: {
      primary: horrorColors.primary,
      accent: horrorColors.accent,
      secondary: horrorColors.secondary,
      success: horrorColors.success,
      error: horrorColors.error,
      warning: horrorColors.warning,
      info: horrorColors.info,
      // Contrast pins: failure tiers derive from error (#8b2942), which
      // reads 2.16:1 against the 20%-mix badge background (2.03:1 at the
      // crit-failure 30% mix). A brighter blood crimson — between the
      // horror primary 300/400 shades — reaches 3.43:1 / 3.06:1
      // (computed — see outcome-tokens.test.ts).
      outcome: {
        failure: "#c63d60",
        criticalFailure: "#c63d60",
      },
      background: {
        primary: "#0a0808", // Near black with red tint
        secondary: "#0f0c0c",
        tertiary: "#141010",
      },
      foreground: {
        primary: "#e0d8d8",
        secondary: "#a09090",
        muted: "#605858",
      },
      surface: {
        primary: "#0e0a0a",
        elevated: "#161212",
        overlay: "rgba(10, 8, 8, 0.95)",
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
      inset: "inset 3px 3px 0 rgba(0, 0, 0, 0.6), inset -1px -1px 0 rgba(139, 41, 66, 0.2)",
      raised: "3px 3px 0 rgba(0, 0, 0, 0.9), -1px -1px 0 rgba(139, 41, 66, 0.3)",
      glow: "0 0 12px rgba(139, 41, 66, 0.4)", // Ominous crimson glow
    },
    effects: ["vignette"],
    borderStyle: "gothic",
  },
  typography: {
    fontFamily: {
      pixel: ["Press Start 2P", "monospace"],
      body: ["Palatino Linotype", "Book Antiqua", "serif"],
    },
    fontSizes: {
      xs: "8px",
      sm: "12px",
      base: "16px",
      lg: "20px",
      xl: "24px",
    },
  },
  animation: {
    timingFunction: "steps(4, end)",
    duration: {
      fast: "150ms",
      normal: "300ms",
      slow: "600ms", // Slow, dread-inducing
    },
    transition: "pixelate",
  },
  clearanceLevels: undefined,
};
