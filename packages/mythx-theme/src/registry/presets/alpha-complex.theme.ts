import type { PixelThemeConfig } from "../../config/theme-config.js";
import { paranoiaColors, clearanceLevelColors } from "../../config/color-scales.js";

/**
 * Alpha Complex - Paranoia Theme
 *
 * Friend Computer aesthetic - clinical, bureaucratic, and mandatory happiness.
 * Clearance-based color coding from Infrared to Ultraviolet.
 * Sterile backgrounds with red accents. STAY ALERT. TRUST NO ONE.
 */
export const alphaComplexTheme: PixelThemeConfig = {
  name: "alpha-complex",
  displayName: "Alpha Complex",
  genre: "paranoia",
  colors: {
    dark: {
      primary: paranoiaColors.primary,
      accent: paranoiaColors.accent,
      secondary: paranoiaColors.secondary,
      success: paranoiaColors.success,
      error: paranoiaColors.error,
      warning: paranoiaColors.warning,
      info: paranoiaColors.info,
      background: {
        primary: "#1a1a1a", // Infrared black
        secondary: "#222222",
        tertiary: "#2a2a2a",
      },
      foreground: {
        primary: "#ffffff",
        secondary: "#cccccc",
        muted: "#888888",
      },
      surface: {
        primary: "#202020",
        elevated: "#282828",
        overlay: "rgba(26, 26, 26, 0.98)",
      },
    },
    light: {
      primary: paranoiaColors.primary,
      accent: paranoiaColors.accent,
      secondary: {
        500: "#1a1a1a", // Flip to black text
      },
      success: paranoiaColors.success,
      error: paranoiaColors.error,
      warning: paranoiaColors.warning,
      info: paranoiaColors.info,
      // Contrast pin: derived success (#00cc00) reads 1.62:1 against the
      // 20%-mix badge background on clinical white. Darker clearance green
      // reaches 3.07:1 (computed — see outcome-tokens.test.ts).
      outcome: {
        success: "#008a00",
      },
      background: {
        primary: "#f0f0f0", // Clinical white
        secondary: "#e8e8e8",
        tertiary: "#e0e0e0",
      },
      foreground: {
        primary: "#1a1a1a",
        secondary: "#333333",
        muted: "#666666",
      },
      surface: {
        primary: "#ffffff",
        elevated: "#f8f8f8",
        overlay: "rgba(240, 240, 240, 0.98)",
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
      inset: "inset 2px 2px 0 rgba(0, 0, 0, 0.3)",
      raised: "2px 2px 0 rgba(0, 0, 0, 0.5)",
      glow: "0 0 4px rgba(204, 0, 0, 0.5)", // Red glow for warnings
    },
    effects: ["none"], // Clinical, no effects
    borderStyle: "clinical",
  },
  typography: {
    fontFamily: {
      pixel: ["Share Tech Mono", "Consolas", "monospace"],
      terminal: ["Share Tech Mono", "Consolas", "monospace"],
      body: ["Arial", "Helvetica", "sans-serif"],
    },
    fontSizes: {
      xs: "10px",
      sm: "12px",
      base: "14px",
      lg: "18px",
      xl: "24px",
    },
  },
  animation: {
    timingFunction: "steps(2, end)", // Very choppy, bureaucratic
    duration: {
      fast: "100ms",
      normal: "200ms",
      slow: "400ms",
    },
    transition: "flash",
  },
  clearanceLevels: clearanceLevelColors,
};
