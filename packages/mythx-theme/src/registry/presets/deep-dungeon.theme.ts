import type { PixelThemeConfig } from "../../config/theme-config.js";
import { dungeonColors } from "../../config/color-scales.js";

/**
 * Deep Dungeon - Dungeon Crawl Theme
 *
 * Underground exploration with stone grays and torchlight oranges.
 * Flickering torch effect, stone-textured borders.
 */
export const deepDungeonTheme: PixelThemeConfig = {
  name: "deep-dungeon",
  displayName: "Deep Dungeon",
  genre: "dungeon",
  colors: {
    dark: {
      primary: dungeonColors.primary,
      accent: dungeonColors.accent,
      secondary: dungeonColors.secondary,
      success: dungeonColors.success,
      error: dungeonColors.error,
      warning: dungeonColors.warning,
      info: dungeonColors.info,
      // Contrast pins: failure tiers derive from error (#a03030), which
      // reads 2.54:1 against the 20%-mix badge background on cave black
      // (2.33:1 at the crit-failure 30% mix). A brighter ember red reaches
      // 3.45:1 / 3.05:1 (computed — see outcome-tokens.test.ts).
      outcome: {
        failure: "#c64040",
        criticalFailure: "#c64040",
      },
      background: {
        primary: "#08080a", // Cave black
        secondary: "#0e0e12",
        tertiary: "#14141a",
      },
      foreground: {
        primary: "#d8d0c8",
        secondary: "#a09890",
        muted: "#686058",
      },
      surface: {
        primary: "#0c0c10",
        elevated: "#141418",
        overlay: "rgba(8, 8, 10, 0.95)",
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
      inset: "inset 2px 2px 0 rgba(255, 255, 255, 0.1), inset -2px -2px 0 rgba(0, 0, 0, 0.4)",
      raised: "2px 2px 0 rgba(0, 0, 0, 0.7), -1px -1px 0 rgba(224, 112, 32, 0.2)",
      glow: "0 0 16px rgba(224, 112, 32, 0.4), 0 0 32px rgba(224, 112, 32, 0.2)", // Warm torchlight
    },
    effects: ["none"], // torch-flicker removed - strobing is an accessibility hazard
    borderStyle: "stone",
  },
  typography: {
    fontFamily: {
      pixel: ["Press Start 2P", "monospace"],
      body: ["Georgia", "serif"],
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
      fast: "100ms",
      normal: "250ms",
      slow: "500ms",
    },
    transition: "wipe-left",
  },
  clearanceLevels: undefined,
};
