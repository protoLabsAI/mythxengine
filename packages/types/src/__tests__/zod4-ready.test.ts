/**
 * Tests pinning the behavior of the zod-4-ready refactors (#876 F1):
 * - two-argument z.record in the sync-event payload fallback
 * - the Inventory equipment default spelled as the full output value
 *
 * These assertions must hold identically on zod 3.25 and zod 4, so the
 * version flip lands without a behavior change.
 */

import { describe, it, expect } from "vitest";
import { InventorySchema, EquipmentLoadoutSchema } from "../game/items.js";
import { GameEventForSyncSchema } from "../snapshots.js";

/** The equipment loadout every slot defaults to — all eight slots null. */
const EMPTY_LOADOUT = {
  mainHand: null,
  offHand: null,
  head: null,
  body: null,
  hands: null,
  feet: null,
  accessory1: null,
  accessory2: null,
};

describe("InventorySchema equipment default", () => {
  it("fills equipment with every slot null when parsing {}", () => {
    const inventory = InventorySchema.parse({});
    expect(inventory.equipment).toEqual(EMPTY_LOADOUT);
  });

  it("fills equipment when the key is omitted from an otherwise-full inventory", () => {
    const inventory = InventorySchema.parse({ items: [], maxSlots: 20, gold: 0 });
    expect(inventory.equipment).toEqual(EMPTY_LOADOUT);
  });

  it("matches the loadout schema's own default output", () => {
    const loadout = EquipmentLoadoutSchema.parse({});
    expect(InventorySchema.parse({}).equipment).toEqual(loadout);
  });

  it("preserves a provided equipment loadout", () => {
    const inventory = InventorySchema.parse({ equipment: { mainHand: "sword-1" } });
    expect(inventory.equipment).toEqual({ ...EMPTY_LOADOUT, mainHand: "sword-1" });
  });
});

describe("GameEventForSyncSchema generic payload record", () => {
  it("parses an unknown event type with an arbitrary string-keyed payload", () => {
    const event = {
      timestamp: "2026-11-13T00:00:00Z",
      type: "CUSTOM_EXTENSION_EVENT",
      payload: { foo: "bar", count: 3, nested: { a: 1 } },
    };
    const parsed = GameEventForSyncSchema.parse(event);
    expect(parsed).toEqual(event);
  });

  it("accepts an empty payload record", () => {
    const event = {
      timestamp: "2026-11-13T00:00:00Z",
      type: "CUSTOM_EXTENSION_EVENT",
      payload: {},
    };
    expect(GameEventForSyncSchema.parse(event)).toEqual(event);
  });
});
