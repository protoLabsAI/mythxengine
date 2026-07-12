import { describe, it, expect } from "vitest";
import {
  themeRegistry,
  getTheme,
  getThemeIds,
  getThemeDisplayInfo,
  createRegistry,
  validateTheme,
} from "../registry/theme-registry.js";
import { ThemePresetIdSchema, type ThemePresetId } from "../config/theme-config.js";

const EXPECTED_PRESET_IDS = [
  "alpha-complex",
  "cassette-phosphor",
  "cassette-retro",
  "deadband-grim",
  "deep-dungeon",
  "kingdom-quest",
  "neon-terminal",
  "shadow-realm",
] as const;

describe("themeRegistry", () => {
  it("contains exactly the 8 built-in presets", () => {
    expect(Object.keys(themeRegistry).sort()).toEqual([...EXPECTED_PRESET_IDS]);
  });

  it("registry keys all parse as ThemePresetId", () => {
    for (const id of Object.keys(themeRegistry)) {
      expect(ThemePresetIdSchema.parse(id)).toBe(id);
    }
  });

  it("every preset passes schema validation", () => {
    for (const theme of Object.values(themeRegistry)) {
      expect(() => validateTheme(theme)).not.toThrow();
    }
  });
});

describe("getTheme / getThemeIds", () => {
  it("returns the requested theme", () => {
    expect(getTheme("kingdom-quest").genre).toBe("fantasy");
    expect(getTheme("cassette-retro").displayName).toBeTruthy();
  });

  it("throws on unknown theme id", () => {
    expect(() => getTheme("not-a-theme" as ThemePresetId)).toThrow(/not found/);
  });

  it("getThemeIds matches the registry keys", () => {
    expect(getThemeIds().sort()).toEqual([...EXPECTED_PRESET_IDS]);
  });
});

describe("getThemeDisplayInfo", () => {
  it("returns display info for all 8 presets", () => {
    const info = getThemeDisplayInfo();
    expect(info).toHaveLength(8);
    for (const entry of info) {
      expect(entry.id).toBeTruthy();
      expect(entry.displayName).toBeTruthy();
      expect(entry.genre).toBeTruthy();
    }
  });

  it("leads with the cassette/deadband presets (theme-picker ordering)", () => {
    const ids = getThemeDisplayInfo().map((entry) => entry.id);
    expect(ids.slice(0, 3)).toEqual(["deadband-grim", "cassette-retro", "cassette-phosphor"]);
  });
});

describe("createRegistry", () => {
  it("overlays custom themes on the built-ins without mutating them", () => {
    const custom = {
      ...themeRegistry["kingdom-quest"],
      displayName: "Custom Kingdom",
    };
    const registry = createRegistry({ "kingdom-quest": custom });
    expect(registry["kingdom-quest"].displayName).toBe("Custom Kingdom");
    expect(themeRegistry["kingdom-quest"].displayName).not.toBe("Custom Kingdom");
    expect(Object.keys(registry).sort()).toEqual([...EXPECTED_PRESET_IDS]);
  });
});
