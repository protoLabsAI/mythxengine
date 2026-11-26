/**
 * Outcome-tier tokens (Batch G3):
 *
 * - resolveOutcomeColors derives all five tiers from status colors and
 *   honors explicit per-preset overrides
 * - generateThemeCSS / generateCSSVariables emit the --outcome-* vars for
 *   every built-in preset, and the two paths agree
 * - generateUtilityCSS ships the pixel animation utilities, and the full
 *   stylesheet ships the screen-transition classes
 */

import { describe, it, expect } from "vitest";
import {
  generateThemeCSS,
  generateCSSVariables,
  generateUtilityCSS,
  generateFullStylesheet,
  resolveOutcomeColors,
  resolveOutcomeForegroundColors,
  OUTCOME_CSS_VARS,
  OUTCOME_FOREGROUND_CSS_VARS,
} from "../generator/css-generator.js";
import { OutcomeColorOverridesSchema } from "../config/theme-config.js";
import { themeRegistry } from "../registry/index.js";
import type { ColorSchemeColors, OutcomeColors } from "../config/theme-config.js";

const TIER_KEYS = Object.keys(OUTCOME_CSS_VARS) as Array<keyof OutcomeColors>;

describe("resolveOutcomeColors", () => {
  const base: ColorSchemeColors = {
    primary: { 500: "#111111" },
    accent: { 500: "#222222" },
    success: { 500: "#00aa00" },
    error: { 500: "#aa0000" },
    warning: { 500: "#aaaa00" },
    info: { 500: "#0000aa" },
    background: { primary: "#000000" },
  };

  it("derives tiers from status colors when no outcome block is set", () => {
    expect(resolveOutcomeColors(base)).toEqual({
      criticalSuccess: "#aaaa00", // warning — the crit-gold treatment
      success: "#00aa00",
      partial: "#aaaa00", // warning
      failure: "#aa0000",
      criticalFailure: "#aa0000",
    });
  });

  it("falls back to accent/primary when status scales are missing", () => {
    const minimal: ColorSchemeColors = {
      primary: { 500: "#111111" },
      accent: { 500: "#222222" },
      background: { primary: "#000000" },
    };
    expect(resolveOutcomeColors(minimal)).toEqual({
      criticalSuccess: "#222222", // accent
      success: "#222222", // accent
      partial: "#222222", // accent
      failure: "#111111", // primary
      criticalFailure: "#111111", // primary
    });
  });

  it("honors explicit per-preset outcome overrides (full block wins)", () => {
    const custom: ColorSchemeColors = {
      ...base,
      outcome: {
        criticalSuccess: "#ffd700",
        success: "#00ff00",
        partial: "#ff8800",
        failure: "#ff0000",
        criticalFailure: "#880000",
      },
    };
    expect(resolveOutcomeColors(custom)).toEqual(custom.outcome);
  });

  it("merges partial overrides with derived tiers (pinned tiers win, the rest derive)", () => {
    const custom: ColorSchemeColors = {
      ...base,
      outcome: {
        failure: "#ff0000",
        criticalFailure: "#880000",
      },
    };
    expect(resolveOutcomeColors(custom)).toEqual({
      criticalSuccess: "#aaaa00", // derived from warning
      success: "#00aa00", // derived from success
      partial: "#aaaa00", // derived from warning
      failure: "#ff0000", // pinned
      criticalFailure: "#880000", // pinned
    });
  });
});

describe("outcome token emission", () => {
  const presets = Object.values(themeRegistry);

  it("covers all 8 built-in presets", () => {
    expect(presets).toHaveLength(8);
  });

  it.each(presets.map((p) => [p.name, p] as const))(
    "%s emits every --outcome-* var in both generator paths",
    (_name, theme) => {
      const css = generateThemeCSS(theme, "dark");
      const vars = generateCSSVariables(theme, "dark");
      const resolved = resolveOutcomeColors(theme.colors.dark);

      for (const tier of TIER_KEYS) {
        const varName = OUTCOME_CSS_VARS[tier];
        // string path emits the var with the resolved value
        expect(css).toContain(`${varName}: ${resolved[tier]};`);
        // runtime path agrees
        expect(vars[varName]).toBe(resolved[tier]);
        // resolved value is a concrete color, not empty
        expect(resolved[tier]).toBeTruthy();
      }
    }
  );

  it("derives unpinned tiers from each preset's own status colors", () => {
    for (const theme of presets) {
      const colors = theme.colors.dark;
      const vars = generateCSSVariables(theme, "dark");
      if (!colors.outcome?.success) {
        expect(vars["--outcome-success"]).toBe(colors.success?.["500"] ?? colors.accent["500"]);
      }
      if (!colors.outcome?.failure) {
        expect(vars["--outcome-failure"]).toBe(colors.error?.["500"] ?? colors.primary["500"]);
      }
      if (!colors.outcome?.partial) {
        expect(vars["--outcome-partial"]).toBe(colors.warning?.["500"] ?? colors.accent["500"]);
      }
    }
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * Contrast pins (G2 follow-up from the G3 review)
 *
 * OutcomeBadge paints tier text in the tier color over a badge background
 * of `color-mix(in srgb, <tier color> 20%, transparent)` (30% for
 * critical_failure), composited over the scheme's `background.primary`.
 * The G3 review measured the worst derived pairs below 3:1; those tiers
 * are now pinned per preset via `colors.<scheme>.outcome`. These tests
 * recompute the WCAG ratio so the pins can never silently regress.
 * ──────────────────────────────────────────────────────────────────────── */

type Rgb = [number, number, number];

function hexToRgbTuple(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Contrast of tier text vs. the `color-mix(tier <pct>%, transparent)` badge
 * background composited over the scheme background. */
function badgeContrast(tierHex: string, backgroundHex: string, mixPct: number): number {
  const tier = hexToRgbTuple(tierHex);
  const base = hexToRgbTuple(backgroundHex);
  const badgeBg = tier.map((v, i) => Math.round(v * mixPct + base[i] * (1 - mixPct))) as Rgb;
  return contrastRatio(tier, badgeBg);
}

describe("outcome-tier contrast pins (≥3:1 on the badge background)", () => {
  // [preset, scheme, tier, badge mix] — the pairs the G3 review flagged
  // (failure pins also cover critical_failure, which derives from the same
  // status color and renders at a 30% mix).
  const pinned: Array<[string, "dark" | "light", keyof OutcomeColors, number]> = [
    ["alpha-complex", "light", "success", 0.2], // was 1.62:1 derived
    ["kingdom-quest", "light", "criticalSuccess", 0.2], // was 2.08:1 derived
    ["kingdom-quest", "light", "partial", 0.2], // was 2.08:1 derived
    ["shadow-realm", "dark", "failure", 0.2], // was 2.16:1 derived
    ["shadow-realm", "dark", "criticalFailure", 0.3], // was 2.03:1 derived
    ["deep-dungeon", "dark", "failure", 0.2], // was 2.54:1 derived
    ["deep-dungeon", "dark", "criticalFailure", 0.3], // was 2.33:1 derived
    ["deadband-grim", "dark", "success", 0.2], // was 2.75:1 derived
    ["cassette-retro", "dark", "failure", 0.2], // was 2.92:1 derived
    ["cassette-retro", "dark", "criticalFailure", 0.3], // was 2.64:1 derived
  ];

  it.each(pinned)("%s/%s %s reaches ≥3:1", (presetId, scheme, tier, mixPct) => {
    const theme = themeRegistry[presetId as keyof typeof themeRegistry];
    const colors =
      scheme === "dark" ? theme.colors.dark : (theme.colors.light ?? theme.colors.dark);
    const resolved = resolveOutcomeColors(colors);
    // The pin must be explicit (not a drifting derived value)…
    expect(colors.outcome?.[tier]).toBeTruthy();
    // …and must actually clear 3:1 on the badge background.
    const ratio = badgeContrast(resolved[tier], colors.background.primary, mixPct);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });
});

describe("on-tier foreground tokens (filled outcome banners, ≥4.5:1)", () => {
  const presets = Object.values(themeRegistry);
  const schemes = ["dark", "light"] as const;

  it("covers all 8 built-in presets", () => {
    expect(presets).toHaveLength(8);
  });

  it.each(presets.flatMap((p) => schemes.map((s) => [p.name, s, p] as const)))(
    "%s/%s: every tier color vs. its foreground reaches ≥4.5:1",
    (_name, scheme, theme) => {
      const colors =
        scheme === "dark" ? theme.colors.dark : (theme.colors.light ?? theme.colors.dark);
      const tiers = resolveOutcomeColors(colors);
      const foregrounds = resolveOutcomeForegroundColors(colors);
      const vars = generateCSSVariables(theme, scheme);
      for (const tier of TIER_KEYS) {
        const ratio = contrastRatio(hexToRgbTuple(tiers[tier]), hexToRgbTuple(foregrounds[tier]));
        expect(ratio, `${tier} ${tiers[tier]} on ${foregrounds[tier]}`).toBeGreaterThanOrEqual(4.5);
        expect(vars[OUTCOME_FOREGROUND_CSS_VARS[tier]]).toBe(foregrounds[tier]);
      }
    }
  );

  const base: ColorSchemeColors = {
    primary: { 500: "#111111" },
    accent: { 500: "#222222" },
    success: { 500: "#00aa00" },
    error: { 500: "#aa0000" },
    warning: { 500: "#ffdd00" },
    // Short-hex pure black/white: tie with the #000000/#ffffff candidates,
    // so the preset's own values must be the ones picked.
    background: { primary: "#000" },
    foreground: { primary: "#fff" },
  };

  it("derives the highest-contrast candidate (foreground, background, black, white)", () => {
    // Bright yellow takes the dark scheme background; dark red takes the
    // light scheme foreground (ties prefer the preset's own colors).
    expect(resolveOutcomeForegroundColors(base)).toEqual({
      criticalSuccess: "#000",
      success: "#000",
      partial: "#000",
      failure: "#fff",
      criticalFailure: "#fff",
    });
    // Pure black/white beat a muddy scheme pair.
    const muddy: ColorSchemeColors = {
      ...base,
      background: { primary: "#555555" },
      foreground: { primary: "#777777" },
    };
    expect(resolveOutcomeForegroundColors(muddy).criticalSuccess).toBe("#000000");
    expect(resolveOutcomeForegroundColors(muddy).failure).toBe("#ffffff");
  });

  it("an explicit per-tier foreground override wins over the derivation", () => {
    const pinned: ColorSchemeColors = {
      ...base,
      outcome: { foreground: { failure: "#123456" } },
    };
    const resolved = resolveOutcomeForegroundColors(pinned);
    expect(resolved.failure).toBe("#123456");
    // unpinned tiers keep deriving
    expect(resolved.criticalFailure).toBe("#fff");
    expect(resolved.success).toBe("#000");
    // tier colors are unaffected by a foreground pin
    expect(resolveOutcomeColors(pinned)).toEqual(resolveOutcomeColors(base));
    const theme = { ...themeRegistry["deep-dungeon"] };
    const vars = generateCSSVariables(
      { ...theme, colors: { ...theme.colors, dark: pinned } },
      "dark"
    );
    expect(vars["--outcome-failure-foreground"]).toBe("#123456");
    const css = generateThemeCSS({ ...theme, colors: { ...theme.colors, dark: pinned } }, "dark");
    expect(css).toContain("--outcome-failure-foreground: #123456;");
  });

  it("falls back to the scheme foreground when a tier color isn't hex", () => {
    const rgbTier: ColorSchemeColors = { ...base, outcome: { failure: "rgb(10, 20, 30)" } };
    expect(resolveOutcomeForegroundColors(rgbTier).failure).toBe("#fff");
  });

  describe("OutcomeColorOverridesSchema", () => {
    it("accepts optional per-tier foreground overrides", () => {
      expect(
        OutcomeColorOverridesSchema.parse({
          failure: "#ff0000",
          foreground: { failure: "#ffffff", criticalSuccess: "#000000" },
        })
      ).toEqual({
        failure: "#ff0000",
        foreground: { failure: "#ffffff", criticalSuccess: "#000000" },
      });
      expect(OutcomeColorOverridesSchema.parse({})).toEqual({});
      expect(OutcomeColorOverridesSchema.parse({ foreground: {} })).toEqual({ foreground: {} });
    });

    it("stays strict: unknown keys are rejected at both levels", () => {
      expect(OutcomeColorOverridesSchema.safeParse({ crit: "#fff" }).success).toBe(false);
      expect(OutcomeColorOverridesSchema.safeParse({ foreground: { crit: "#fff" } }).success).toBe(
        false
      );
      expect(OutcomeColorOverridesSchema.safeParse({ foreground: { failure: 1 } }).success).toBe(
        false
      );
    });

    it("every built-in preset's outcome block parses", () => {
      for (const theme of presets) {
        for (const colors of [theme.colors.dark, theme.colors.light]) {
          if (colors?.outcome) {
            expect(OutcomeColorOverridesSchema.safeParse(colors.outcome).success).toBe(true);
          }
        }
      }
    });
  });
});

describe("pixel animation + transition utilities (Batch G3 ports)", () => {
  it("generateUtilityCSS ships the animate-pixel-* utilities and keyframes", () => {
    const css = generateUtilityCSS();
    for (const name of ["pulse", "bounce", "blink", "spin", "fade-in", "pop"]) {
      expect(css).toContain(`@keyframes pixel-${name}`);
      expect(css).toContain(`.animate-pixel-${name}`);
    }
  });

  it("generateFullStylesheet ships the screen-transition classes", () => {
    const theme = themeRegistry["cassette-retro"];
    const css = generateFullStylesheet(theme, "dark");
    for (const cls of [
      ".transition-pixel-scanline-in",
      ".transition-pixel-scanline-out",
      ".transition-pixel-flash-in",
      ".transition-pixel-flash-out",
      ".transition-pixel-wipe-in",
      ".transition-pixel-pixelate-in",
      ".transition-pixel-glitch-in",
    ]) {
      expect(css).toContain(cls);
    }
    for (const kf of [
      "@keyframes scanline-in",
      "@keyframes flash-in",
      "@keyframes wipe-left-in",
      "@keyframes pixelate-in",
      "@keyframes glitch-in",
    ]) {
      expect(css).toContain(kf);
    }
  });
});
