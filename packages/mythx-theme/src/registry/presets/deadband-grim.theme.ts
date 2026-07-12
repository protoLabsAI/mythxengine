import type { PixelThemeConfig } from "../../config/theme-config.js";
import { grimColors } from "../../config/color-scales.js";

/**
 * Deadband — Doomed Seas (RETRO-PULP GRIMDARK)
 *
 * The de-neon theme. Warm-dark earthy: weathered steel / rust / olive over a warm
 * near-black, bone-tan ink, dusty-orange primary, and a RATIONED red+amber accent.
 * Emboss/deboss replace glow; vignette only (no crt-glow); pulp poster type.
 * Anchored on "COSMIC DOOMED SEAS / Voyage of the Blazing Sun".
 */
export const deadbandGrimTheme: PixelThemeConfig = {
  name: "deadband-grim",
  displayName: "Deadband — Doomed Seas",
  genre: "horror",
  colors: {
    dark: {
      primary: grimColors.primary,
      accent: grimColors.accent,
      secondary: grimColors.secondary,
      success: grimColors.success,
      error: grimColors.error,
      warning: grimColors.warning,
      info: grimColors.info,
      // Contrast pin: derived success (#5d6b3f olive) reads 2.75:1 against
      // the 20%-mix badge background on the warm near-black. A slightly
      // lifted olive reaches 3.09:1 while staying rationed and de-neon
      // (computed — see outcome-tokens.test.ts).
      outcome: {
        success: "#657545",
      },
      background: { primary: "#14110f", secondary: "#1f1a16", tertiary: "#3a2c20" },
      foreground: { primary: "#c9b89a", secondary: "#9a8f78", muted: "#6a665c" },
      surface: { primary: "#23282d", elevated: "#2f363c", overlay: "rgba(20, 17, 15, 0.94)" },
    },
  },
  pixel: {
    gridUnit: 8,
    borderWidth: { thin: 1, medium: 1, thick: 2 },
    shadows: {
      // emboss/deboss replace glow — NO currentColor glow anywhere.
      inset: "inset 0 1px 0 rgba(0,0,0,0.6), inset 0 -1px 0 rgba(131,141,149,0.18)",
      raised: "0 2px 0 rgba(0,0,0,0.7), inset 0 1px 0 rgba(131,141,149,0.30)",
      glow: "inset 0 1px 0 rgba(131,141,149,0.35), inset 0 -1px 0 rgba(0,0,0,0.55)",
    },
    effects: ["vignette"],
    borderStyle: "simple",
  },
  typography: {
    fontFamily: {
      pixel: ["Oswald", "Anton", "Arial Narrow", "sans-serif"],
      terminal: ["Barlow Semi Condensed", "IBM Plex Mono", "monospace"],
      body: ["Barlow Condensed", "Roboto Condensed", "sans-serif"],
    },
    fontSizes: { xs: "10px", sm: "13px", base: "16px", lg: "21px", xl: "28px" },
  },
  animation: {
    timingFunction: "ease",
    duration: { fast: "80ms", normal: "180ms", slow: "320ms" },
    transition: "none",
  },
  clearanceLevels: undefined,
};
