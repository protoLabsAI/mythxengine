import { describe, it, expect } from "vitest";
import {
  generateThemeCSS,
  generateBaseCSS,
  generateUtilityCSS,
  generateFullStylesheet,
  generateCSSVariables,
  OUTCOME_CSS_VARS,
  OUTCOME_FOREGROUND_CSS_VARS,
} from "../generator/css-generator.js";
import { themeRegistry } from "../registry/theme-registry.js";

const theme = themeRegistry["cassette-retro"];

describe("generateThemeCSS", () => {
  const css = generateThemeCSS(theme, "dark");

  it("emits primary and accent color scales with rgb companions", () => {
    expect(css).toMatch(/--color-primary-500: #[0-9a-fA-F]{6};/);
    expect(css).toMatch(/--color-primary-500-rgb: \d+ \d+ \d+;/);
    expect(css).toMatch(/--color-accent-500: #[0-9a-fA-F]{6};/);
  });

  it("emits background tokens", () => {
    expect(css).toContain("--background-primary:");
    expect(css).toContain("--background-primary-rgb:");
  });

  it("falls back to dark colors when a theme has no light scheme", () => {
    const dark = generateThemeCSS(theme, "dark");
    const light = generateThemeCSS(theme, "light");
    if (!theme.colors.light) {
      expect(light).toBe(dark);
    } else {
      expect(light).not.toBe(dark);
    }
  });
});

describe("generateUtilityCSS", () => {
  const css = generateUtilityCSS();

  it("emits the pixel border/shadow/font utilities", () => {
    for (const selector of [
      ".border-pixel",
      ".border-pixel-thin",
      ".border-pixel-thick",
      ".shadow-pixel-raised",
      ".shadow-pixel-glow",
      ".font-pixel",
      ".font-terminal",
    ]) {
      expect(css).toContain(selector);
    }
  });

  it("emits accessibility defaults", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":focus-visible");
  });

  it("emits the skeleton pulse keyframes", () => {
    expect(css).toContain("@keyframes glyphkit-skeleton-pulse");
  });

  it("emits the G1 animation keyframes (spinner, progress sweep, blink)", () => {
    expect(css).toContain("@keyframes pixel-spin");
    expect(css).toContain(".animate-pixel-spin");
    expect(css).toContain("@keyframes glyphkit-progress-sweep");
    expect(css).toContain("@keyframes pixel-blink");
    expect(css).toContain(".animate-pixel-blink");
  });
});

describe("generateFullStylesheet", () => {
  const css = generateFullStylesheet(theme, "dark");

  it("scopes theme vars under the theme's data attribute", () => {
    expect(css).toContain(`[data-theme="${theme.name}"]`);
  });

  it("includes base, theme, and utility layers", () => {
    expect(css).toContain(":root");
    expect(css).toContain(generateBaseCSS());
    expect(css).toContain("--color-primary-500:");
    expect(css).toContain(".border-pixel");
  });
});

describe("generateCSSVariables", () => {
  it("returns an inline-style-ready object", () => {
    const vars = generateCSSVariables(theme, "dark");
    expect(vars["--color-primary-500"]).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(Object.keys(vars).length).toBeGreaterThan(10);
    for (const key of Object.keys(vars)) {
      expect(key.startsWith("--")).toBe(true);
    }
  });
});

describe("outcome-tier foreground tokens", () => {
  const presets = Object.values(themeRegistry);
  const schemes = ["dark", "light"] as const;

  it.each(presets.flatMap((p) => schemes.map((s) => [p.name, s, p] as const)))(
    "%s/%s emits all 5 --outcome-<tier>-foreground vars from both generator paths",
    (_name, scheme, preset) => {
      const css = generateThemeCSS(preset, scheme);
      const vars = generateCSSVariables(preset, scheme);
      const fgVars = Object.values(OUTCOME_FOREGROUND_CSS_VARS);
      expect(fgVars).toHaveLength(5);
      for (const varName of fgVars) {
        const value = vars[varName];
        // runtime (vars-object) path
        expect(value).toMatch(/^#[0-9a-fA-F]{3,6}$/);
        // line-based path emits the same value
        expect(css).toContain(`${varName}: ${value};`);
      }
    }
  );

  it("uses the same keys as OUTCOME_CSS_VARS, suffixed -foreground", () => {
    expect(Object.keys(OUTCOME_FOREGROUND_CSS_VARS)).toEqual(Object.keys(OUTCOME_CSS_VARS));
    for (const key of Object.keys(OUTCOME_CSS_VARS) as Array<keyof typeof OUTCOME_CSS_VARS>) {
      expect(OUTCOME_FOREGROUND_CSS_VARS[key]).toBe(`${OUTCOME_CSS_VARS[key]}-foreground`);
    }
  });
});
