/**
 * Icon registry tests — in particular the lazy default registration that
 * replaced module-side-effect registration (which was unsafe under
 * `"sideEffects": false` tree-shaking).
 *
 * Uses `vi.resetModules()` + dynamic imports so each test gets a fresh
 * registry instance and can exercise ordering guarantees.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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

  it("covers all built-in catalogs (ui, condition, genre, item)", async () => {
    const registry = await freshRegistry();
    expect(registry.hasIcon("ui-menu")).toBe(true);
    expect(registry.hasIcon("condition-poisoned")).toBe(true);
    expect(registry.hasIcon("genre-fantasy")).toBe(true);
    expect(registry.hasIcon("item-sword")).toBe(true);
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

describe("item catalog (#863 prototypes C, D)", () => {
  const ITEM_IDS = [
    "item-weapon",
    "item-armor",
    "item-consumable",
    "item-key",
    "item-quest",
    "item-misc",
    "item-sword",
    "item-axe",
    "item-shield",
    "item-coat",
    "item-tonic",
    "item-lockpicks",
    "item-rope",
    "item-page",
    "item-stone",
  ];

  it("registers all 15 item ids, each with an svg and an emoji", async () => {
    const registry = await freshRegistry();
    expect([...registry.getIconIdsByCategory("item")].sort()).toEqual([...ITEM_IDS].sort());
    for (const id of ITEM_IDS) {
      const icon = registry.getIcon(id);
      expect(icon?.category, id).toBe("item");
      expect(icon?.svg, id).toBeDefined();
      expect(icon?.emoji, id).toBeTruthy();
    }
  });

  it("renders 8x8 crispEdges SVGs, one rect per lit pixel, with no hex colours", async () => {
    const registry = await freshRegistry();
    const { ITEM_PIXEL_MAPS } = await import("../icons/item-icons.js");
    for (const id of ITEM_IDS) {
      const Svg = registry.getIcon(id)?.svg;
      expect(Svg, id).toBeDefined();
      if (!Svg) continue;
      const html = renderToStaticMarkup(createElement(Svg));
      expect(html, id).toContain('viewBox="0 0 8 8"');
      expect(html, id).toContain('shape-rendering="crispEdges"');
      expect(html, id).toContain('aria-hidden="true"');
      expect(html, id).not.toMatch(/#[0-9a-f]{3,6}/i);
      expect(html, id).toMatch(/fill:var\(--/);
    }

    for (const [name, map] of Object.entries(ITEM_PIXEL_MAPS)) {
      expect(map, name).toHaveLength(8);
      for (const row of map) expect(row, name).toMatch(/^[.1-4]{8}$/);
    }
    const sword = registry.getIcon("item-sword")?.svg;
    if (!sword) throw new Error("item-sword missing");
    const lit = ITEM_PIXEL_MAPS.sword.join("").replace(/\./g, "").length;
    const rects = renderToStaticMarkup(createElement(sword)).match(/<rect /g) ?? [];
    expect(rects).toHaveLength(lit);
  });

  it("type icons reuse the specific glyphs", async () => {
    const registry = await freshRegistry();
    const svg = (id: string) => registry.getIcon(id)?.svg;
    expect(svg("item-weapon")).toBe(svg("item-sword"));
    expect(svg("item-armor")).toBe(svg("item-coat"));
    expect(svg("item-consumable")).toBe(svg("item-tonic"));
    expect(svg("item-quest")).toBe(svg("item-page"));
    expect(svg("item-misc")).toBe(svg("item-rope"));
  });
});
