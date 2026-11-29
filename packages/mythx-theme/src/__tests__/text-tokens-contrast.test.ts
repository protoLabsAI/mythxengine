/**
 * Text-grade status tokens (#1259 prerequisite):
 *
 * - generateCSSVariables / generateThemeCSS emit --error-text,
 *   --warning-text and --foreground-muted-text for every preset and scheme
 *   whose source token exists, and the two paths agree
 * - every text token clears WCAG AA (4.5:1) against --surface
 * - a source already at AA is emitted unchanged
 * - the base --error / --warning / --foreground-muted tokens are untouched
 */

import { describe, it, expect } from "vitest";
import {
  generateThemeCSS,
  generateCSSVariables,
  resolveTextGradeColors,
  TEXT_GRADE_CSS_VARS,
} from "../generator/css-generator.js";
import { themeRegistry } from "../registry/index.js";
import type { ColorScheme, ColorSchemeColors } from "../config/theme-config.js";

type Rgb = [number, number, number];

function parseHex(value: string): Rgb {
  const short = /^#([a-f\d])([a-f\d])([a-f\d])$/i.exec(value);
  if (short) {
    return [
      parseInt(short[1] + short[1], 16),
      parseInt(short[2] + short[2], 16),
      parseInt(short[3] + short[3], 16),
    ];
  }
  const long = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(value);
  if (!long) throw new Error(`not a hex color: ${value}`);
  return [parseInt(long[1], 16), parseInt(long[2], 16), parseInt(long[3], 16)];
}

function luminance([r, g, b]: Rgb): number {
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrast(a: string, b: string): number {
  const la = luminance(parseHex(a));
  const lb = luminance(parseHex(b));
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Parse `--name: value;` declarations from a generated CSS block. */
function parseDeclarations(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of css.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)) {
    out[match[1]] = match[2].trim();
  }
  return out;
}

const SCHEMES: ColorScheme[] = ["dark", "light"];

/** Text token → the base token it derives from. */
const SOURCES = {
  "--error-text": "--error",
  "--warning-text": "--warning",
  "--foreground-muted-text": "--foreground-muted",
} as const;

const presetIds = Object.keys(themeRegistry) as Array<keyof typeof themeRegistry>;

describe("text-grade status tokens", () => {
  it("covers all 8 presets", () => {
    expect(presetIds).toHaveLength(8);
  });

  describe.each(presetIds)("%s", (id) => {
    describe.each(SCHEMES)("%s scheme", (scheme) => {
      const theme = themeRegistry[id];
      const vars = generateCSSVariables(theme, scheme);
      const surface = vars["--surface"] ?? vars["--background"];

      it.each(Object.entries(SOURCES))("%s clears AA on --surface", (textVar, sourceVar) => {
        const source = vars[sourceVar];
        if (source === undefined) {
          expect(vars[textVar]).toBeUndefined();
          return;
        }
        const text = vars[textVar];
        expect(text, `${id}/${scheme} ${textVar}`).toBeDefined();
        expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
        if (contrast(source, surface) >= 4.5) {
          expect(text).toBe(source);
        } else {
          expect(text).not.toBe(source);
        }
      });

      it("the CSS string path emits the same text tokens", () => {
        const css = parseDeclarations(generateThemeCSS(theme, scheme));
        for (const textVar of Object.keys(SOURCES)) {
          expect(css[textVar]).toBe(vars[textVar]);
        }
      });

      it("leaves the base fill tokens untouched", () => {
        const colors =
          scheme === "dark" ? theme.colors.dark : (theme.colors.light ?? theme.colors.dark);
        expect(vars["--error"]).toBe(colors.error?.["500"]);
        expect(vars["--warning"]).toBe(colors.warning?.["500"]);
        expect(vars["--foreground-muted"]).toBe(colors.foreground?.muted);
      });
    });
  });

  it("emits an AA source unchanged (neon-terminal --warning, dark)", () => {
    const vars = generateCSSVariables(themeRegistry["neon-terminal"], "dark");
    expect(contrast(vars["--warning"], vars["--surface"])).toBeGreaterThanOrEqual(4.5);
    expect(vars["--warning-text"]).toBe(vars["--warning"]);
  });

  it("lifts a sub-AA source (deadband-grim --error, dark)", () => {
    const vars = generateCSSVariables(themeRegistry["deadband-grim"], "dark");
    expect(contrast(vars["--error"], vars["--surface"])).toBeLessThan(4.5);
    expect(contrast(vars["--error-text"], vars["--surface"])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("resolveTextGradeColors", () => {
  const base: ColorSchemeColors = {
    primary: { 500: "#111111" },
    accent: { 500: "#222222" },
    background: { primary: "#000000" },
  };

  it("omits tokens whose source is absent", () => {
    expect(resolveTextGradeColors(base)).toEqual({});
  });

  it("falls back to background.primary when there is no surface", () => {
    const resolved = resolveTextGradeColors({
      ...base,
      background: { primary: "#ffffff" },
      error: { 500: "#ff6666" },
    });
    expect(resolved.error).toBeDefined();
    expect(contrast(resolved.error ?? "", "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("mixes toward whichever endpoint reaches the target with the smaller mix", () => {
    // Dark red on near-black: lightening is the only viable direction.
    const resolved = resolveTextGradeColors({
      ...base,
      surface: { primary: "#101010" },
      error: { 500: "#801010" },
    });
    const text = resolved.error ?? "";
    expect(contrast(text, "#101010")).toBeGreaterThanOrEqual(4.6);
    expect(luminance(parseHex(text))).toBeGreaterThan(luminance(parseHex("#801010")));
  });

  it("uses the TEXT_GRADE_CSS_VARS names", () => {
    expect(TEXT_GRADE_CSS_VARS).toEqual({
      error: "--error-text",
      warning: "--warning-text",
      foregroundMuted: "--foreground-muted-text",
    });
  });
});
