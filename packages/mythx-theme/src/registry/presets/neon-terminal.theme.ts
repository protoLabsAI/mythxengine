import type { PixelThemeConfig } from "../../config/theme-config.js";
import { scifiColors } from "../../config/color-scales.js";

/**
 * Neon Terminal - Sci-Fi Theme
 *
 * Cyberpunk/tech noir aesthetic with CRT scanlines and glowing borders.
 * Cyans, magentas, and neon greens for maximum retro-futurism.
 */
export const neonTerminalTheme: PixelThemeConfig = {
  name: "neon-terminal",
  displayName: "Neon Terminal",
  genre: "scifi",
  colors: {
    dark: {
      primary: scifiColors.primary,
      accent: scifiColors.accent,
      secondary: scifiColors.secondary,
      success: scifiColors.success,
      error: scifiColors.error,
      warning: scifiColors.warning,
      info: scifiColors.info,
      background: {
        primary: "#0a0a10",
        secondary: "#0f0f18",
        tertiary: "#141420",
      },
      foreground: {
        primary: "#e0f0ff",
        secondary: "#a0c0e0",
        muted: "#607090",
      },
      surface: {
        primary: "#10101a",
        elevated: "#181828",
        overlay: "rgba(10, 10, 16, 0.95)",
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
      inset: "inset 0 0 4px rgba(0, 212, 255, 0.3)",
      raised: "0 0 8px rgba(0, 212, 255, 0.5), 2px 2px 0 rgba(0, 0, 0, 0.8)",
      glow: "0 0 8px currentColor, 0 0 16px currentColor, 0 0 24px currentColor",
    },
    // Scanlines are OPT-IN across the DS (too harsh as a default).
    effects: ["crt-glow"],
    borderStyle: "tech",
  },
  typography: {
    fontFamily: {
      pixel: ["VT323", "Courier New", "monospace"],
      terminal: ["VT323", "Courier New", "monospace"],
      body: ["Share Tech Mono", "Consolas", "monospace"],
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
    transition: "glitch",
  },
  clearanceLevels: undefined,
};
