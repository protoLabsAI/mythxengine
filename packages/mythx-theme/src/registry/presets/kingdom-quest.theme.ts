import type { PixelThemeConfig } from "../../config/theme-config.js";
import { fantasyColors } from "../../config/color-scales.js";

/**
 * Kingdom Quest - Fantasy Theme
 *
 * Classic fantasy adventure with royal purples and golds.
 * Ornate borders, no special effects for timeless feel.
 */
export const kingdomQuestTheme: PixelThemeConfig = {
  name: "kingdom-quest",
  displayName: "Kingdom Quest",
  genre: "fantasy",
  colors: {
    dark: {
      primary: fantasyColors.primary,
      accent: fantasyColors.accent,
      secondary: fantasyColors.secondary,
      success: fantasyColors.success,
      error: fantasyColors.error,
      warning: fantasyColors.warning,
      info: fantasyColors.info,
      background: {
        primary: "#0a0a0c",
        secondary: "#12121a",
        tertiary: "#1a1a24",
      },
      foreground: {
        primary: "#f0f0f5",
        secondary: "#c0c0d0",
        muted: "#808090",
      },
      surface: {
        primary: "#16161e",
        elevated: "#1e1e28",
        overlay: "rgba(10, 10, 12, 0.9)",
      },
    },
    light: {
      primary: fantasyColors.primary,
      accent: fantasyColors.accent,
      secondary: fantasyColors.secondary,
      success: fantasyColors.success,
      error: fantasyColors.error,
      warning: fantasyColors.warning,
      info: fantasyColors.info,
      // Contrast pins: crit/partial derive from warning (#d68a1c), which
      // reads 2.08:1 against the 20%-mix badge background on parchment.
      // Deeper royal amber reaches 3.06:1 (computed — see
      // outcome-tokens.test.ts).
      outcome: {
        criticalSuccess: "#a76b16",
        partial: "#a76b16",
      },
      background: {
        primary: "#f5f0e6",
        secondary: "#ebe5d8",
        tertiary: "#e0d8c8",
      },
      foreground: {
        primary: "#1a1815",
        secondary: "#3a3530",
        muted: "#6a6560",
      },
      surface: {
        primary: "#ffffff",
        elevated: "#faf8f4",
        overlay: "rgba(245, 240, 230, 0.95)",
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
      inset: "inset 2px 2px 0 rgba(0, 0, 0, 0.5), inset -1px -1px 0 rgba(212, 167, 44, 0.2)",
      raised: "2px 2px 0 rgba(0, 0, 0, 0.8), -1px -1px 0 rgba(212, 167, 44, 0.3)",
      glow: "0 0 8px rgba(212, 167, 44, 0.5)",
    },
    effects: ["none"],
    borderStyle: "ornate",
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
      normal: "200ms",
      slow: "400ms",
    },
    transition: "flash",
  },
  clearanceLevels: undefined,
};
