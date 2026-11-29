import { describe, it, expect } from "vitest";
import {
  hexToRgb,
  getContrastRatio,
  getLuminance,
  isLight,
  lighten,
  mix,
} from "../generator/color-converter.js";

describe("hexToRgb", () => {
  it("expands three-digit shorthand, with or without #", () => {
    expect(hexToRgb("#000")).toEqual({ r: 0, g: 0, b: 0 });
    expect(hexToRgb("abc")).toEqual({ r: 170, g: 187, b: 204 });
    expect(hexToRgb("#FfF")).toEqual({ r: 255, g: 255, b: 255 });
  });

  it("still parses six-digit hex", () => {
    expect(hexToRgb("#a1b2c3")).toEqual({ r: 161, g: 178, b: 195 });
    expect(hexToRgb("a1b2c3")).toEqual({ r: 161, g: 178, b: 195 });
  });

  it("throws on anything else", () => {
    for (const bad of ["#abcd", "zzz", "", "#", "#12345", "#1234567", "rgb(0,0,0)", "red"]) {
      expect(() => hexToRgb(bad)).toThrow(`Invalid hex color: ${bad}`);
    }
  });
});

describe("utilities built on hexToRgb accept shorthand", () => {
  it("getContrastRatio('#000', '#fff') is 21", () => {
    expect(getContrastRatio("#000", "#fff")).toBeCloseTo(21, 2);
  });

  it("shorthand and long form agree", () => {
    expect(getLuminance("#abc")).toBe(getLuminance("#aabbcc"));
    expect(isLight("#fff")).toBe(true);
    expect(isLight("#000")).toBe(false);
    expect(lighten("#000", 0)).toBe("#000000");
    expect(mix("#000", "#fff", 0)).toBe(mix("#000000", "#ffffff", 0));
  });
});
