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
  OUTCOME_CSS_VARS,
} from "../generator/css-generator.js";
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

  it("honors explicit per-preset outcome overrides (partial application not allowed by schema, full block wins)", () => {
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

  it("derives from each preset's own status colors", () => {
    for (const theme of presets) {
      const colors = theme.colors.dark;
      const vars = generateCSSVariables(theme, "dark");
      if (!colors.outcome) {
        expect(vars["--outcome-success"]).toBe(colors.success?.["500"] ?? colors.accent["500"]);
        expect(vars["--outcome-failure"]).toBe(colors.error?.["500"] ?? colors.primary["500"]);
        expect(vars["--outcome-partial"]).toBe(colors.warning?.["500"] ?? colors.accent["500"]);
      }
    }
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
