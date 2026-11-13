/**
 * list_world_packs tool.
 *
 * Guards the zod-4 migration: the per-section validation schema uses
 * `z.record(z.string(), z.unknown())` (two-argument form, valid under both
 * zod 3.25 and zod 4). These tests pin that the tool still validates packs,
 * counts each section's entries, and skips packs that fail the schema.
 */

import { describe, it, expect, vi } from "vitest";
import type { ToolContext, IWorldPackManager, IEventBus } from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { listWorldPacksTool } from "../worldpack/list-world-packs.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

function createContext(packs: Record<string, unknown>): ToolContext {
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async (id: string) => packs[id] ?? null),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => Object.keys(packs)),
  };
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  return {
    sessions: createSessionManagerDouble(new Map()),
    worldPacks,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
}

function makePack(id: string, counts: Partial<Record<string, number>> = {}) {
  const section = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`e${i}`, { id: `e${i}` }]));
  return {
    meta: { id, name: `Pack ${id}`, tagline: `Tagline ${id}` },
    archetypes: section(counts.archetypes ?? 0),
    monsters: section(counts.monsters ?? 0),
    items: section(counts.items ?? 0),
    encounters: section(counts.encounters ?? 0),
    locations: section(counts.locations ?? 0),
    npcs: section(counts.npcs ?? 0),
  };
}

describe("listWorldPacksTool", () => {
  it("validates records and reports per-section content counts", async () => {
    const ctx = createContext({
      "pack-a": makePack("pack-a", {
        archetypes: 2,
        monsters: 3,
        items: 1,
        encounters: 4,
        locations: 5,
        npcs: 6,
      }),
    });

    const result = await listWorldPacksTool.handler({}, ctx);

    expect(result.count).toBe(1);
    expect(result.packs[0]).toEqual({
      id: "pack-a",
      name: "Pack pack-a",
      tagline: "Tagline pack-a",
      contentCounts: {
        archetypes: 2,
        monsters: 3,
        items: 1,
        encounters: 4,
        locations: 5,
        npcs: 6,
      },
    });
  });

  it("skips packs that fail the record schema and keeps the valid ones", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctx = createContext({
      "pack-good": makePack("pack-good", { monsters: 1 }),
      // `monsters` is not an object record → fails z.record(z.string(), ...)
      "pack-bad": {
        meta: { id: "pack-bad", name: "Bad", tagline: "nope" },
        archetypes: {},
        monsters: "not-a-record",
        items: {},
        encounters: {},
        locations: {},
        npcs: {},
      },
    });

    const result = await listWorldPacksTool.handler({}, ctx);

    expect(result.count).toBe(1);
    expect(result.packs.map((p) => p.id)).toEqual(["pack-good"]);
    warn.mockRestore();
  });

  it("returns an empty list when no packs are stored", async () => {
    const ctx = createContext({});
    const result = await listWorldPacksTool.handler({}, ctx);
    expect(result).toEqual({ count: 0, packs: [] });
  });
});
