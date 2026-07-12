/**
 * Icon registry tests — in particular the lazy default registration that
 * replaced module-side-effect registration (which was unsafe under
 * `"sideEffects": false` tree-shaking).
 *
 * Uses `vi.resetModules()` + dynamic imports so each test gets a fresh
 * registry instance and can exercise ordering guarantees.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

async function freshRegistry() {
  vi.resetModules();
  return import("../icons/icon-registry.js");
}

beforeEach(() => {
  vi.resetModules();
});

describe("lazy default registration", () => {
  it("registers built-in catalogs on first getIcon without any side-effect import", async () => {
    const registry = await freshRegistry();
    const icon = registry.getIcon("ui-close");
    expect(icon).toBeDefined();
    expect(icon?.category).toBe("ui");
    expect(icon?.svg).toBeDefined();
  });

  it("covers all three built-in catalogs (ui, condition, genre)", async () => {
    const registry = await freshRegistry();
    expect(registry.hasIcon("ui-menu")).toBe(true);
    expect(registry.hasIcon("condition-poisoned")).toBe(true);
    expect(registry.hasIcon("genre-fantasy")).toBe(true);
  });

  it("custom registrations made BEFORE first lookup are not clobbered by defaults", async () => {
    const registry = await freshRegistry();
    registry.registerIcon("ui-close", {
      name: "custom-close",
      category: "ui",
      emoji: "❌",
    });
    // First read triggers default registration — must not overwrite the override.
    expect(registry.getIcon("ui-close")?.name).toBe("custom-close");
    // Other defaults still land.
    expect(registry.getIcon("ui-menu")).toBeDefined();
  });

  it("custom registrations made AFTER first lookup override defaults", async () => {
    const registry = await freshRegistry();
    expect(registry.getIcon("ui-close")?.name).toBe("close");
    registry.registerIcons({
      "ui-close": { name: "late-override", category: "ui", emoji: "❌" },
    });
    expect(registry.getIcon("ui-close")?.name).toBe("late-override");
  });

  it("registerDefaultIcons is an idempotent eager alternative", async () => {
    const registry = await freshRegistry();
    registry.registerDefaultIcons();
    const count = registry.getAllIconIds().length;
    registry.registerDefaultIcons();
    expect(registry.getAllIconIds().length).toBe(count);
    expect(count).toBeGreaterThan(50);
  });
});

describe("registry queries", () => {
  it("getIconsByCategory / getIconIdsByCategory filter correctly", async () => {
    const registry = await freshRegistry();
    const genreIcons = registry.getIconsByCategory("genre");
    expect(genreIcons.length).toBeGreaterThan(0);
    expect(genreIcons.every((icon) => icon.category === "genre")).toBe(true);

    const genreIds = registry.getIconIdsByCategory("genre");
    expect(genreIds.length).toBe(genreIcons.length);
    expect(genreIds.every((id) => id.startsWith("genre-"))).toBe(true);
  });

  it("getIconEmoji returns the emoji fallback and '?' for unknown ids", async () => {
    const registry = await freshRegistry();
    expect(registry.getIconEmoji("condition-poisoned")).toBe("💀");
    expect(registry.getIconEmoji("does-not-exist")).toBe("?");
  });

  it("iconSizeMap exposes the 8px-multiple size presets", async () => {
    const registry = await freshRegistry();
    expect(registry.iconSizeMap).toEqual({ xs: 16, sm: 24, md: 32, lg: 48, xl: 64 });
  });
});
