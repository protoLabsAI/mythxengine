import type { PixelThemeConfig } from "../../config/theme-config.js";
import { oxideColors } from "../../config/color-scales.js";

/**
 * Cassette Retro — "Deadband Terminal" (Oxide / amber — the LEAD mood)
 *
 * The "used future": a warm amber P3 readout set in aged-ABS beige hardware —
 * plastic-and-tape, salvaged, load-bearing. Colour is rationed: bright amber for
 * live segments, rust red strictly for fault. A deliberate retune of
 * `neon-terminal`. The green sibling mood lives in `cassette-phosphor`.
 */
export const cassetteRetroTheme: PixelThemeConfig = {
  name: "cassette-retro",
  displayName: "Deadband Terminal",
  genre: "scifi",
  colors: {
    dark: {
      primary: oxideColors.primary,
      accent: oxideColors.accent,
      secondary: oxideColors.secondary,
      success: oxideColors.success,
      error: oxideColors.error,
      warning: oxideColors.warning,
      info: oxideColors.info,
      // Contrast pins: failure tiers derive from error (#c0241b), which
      // reads 2.92:1 against the 20%-mix badge background (2.64:1 at the
      // crit-failure 30% mix). A hotter fault red reaches 3.47:1 / 3.08:1
      // while staying strictly-for-fault (computed — see
      // outcome-tokens.test.ts).
      outcome: {
        failure: "#d9291e",
        criticalFailure: "#d9291e",
      },
      background: {
        primary: "#0D0A06",
        secondary: "#1A1409",
        tertiary: "#C7B89A",
      },
      foreground: {
        primary: "#FFB000",
        secondary: "#A0560A",
        muted: "#5A554B",
      },
      surface: {
        primary: "#1A1409",
        elevated: "#241B0C",
        overlay: "rgba(13, 10, 6, 0.94)",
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
      inset: "inset 0 0 6px rgba(211, 86, 0, 0.18)",
      raised: "0 0 8px rgba(211, 86, 0, 0.35), 3px 3px 0 rgba(0, 0, 0, 0.85)",
      glow: "0 0 6px currentColor, 0 0 12px currentColor",
    },
    // Scanlines are OPT-IN (too harsh as a default). Add "scanlines" back here
    // (or set the effect-scanlines class) when a surface explicitly wants them.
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
