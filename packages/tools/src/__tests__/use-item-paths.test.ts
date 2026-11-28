/**
 * use_item effect branches (#946): healing capped at max HP, the generic
 * `effect` branch, a usable non-consumable, and the two refusals.
 */

import { describe, expect, it, vi } from "vitest";
import {
  CharacterInventorySchema,
  createEmptySession,
  type Character,
  type SessionState,
  type ToolContext,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { useItemTool } from "../inventory/use-item.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function character(id: string, name: string, hp: { current: number; max: number }): Character {
  return {
    id,
    name,
    archetypeId: "test",
    abilities: {},
    hp,
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
  };
}

function setup(hp: { current: number; max: number } = { current: 4, max: 10 }) {
  const session: SessionState = createEmptySession("s1", "Test");
  session.characters.pc = {
    ...character("pc", "Hero", hp),
    inventory: CharacterInventorySchema.parse({
      mode: "itemized",
      weight: { current: 0, max: 100 },
      items: [
        {
          id: "potion",
          name: "Healing Potion",
          description: "",
          type: "consumable",
          healAmount: 5,
        },
        {
          id: "salve",
          name: "Smelling Salts",
          description: "",
          type: "consumable",
          effect: "Wakes the unconscious",
        },
        {
          id: "lantern",
          name: "Signal Lantern",
          description: "",
          type: "misc",
          usable: true,
          effect: "Signals the ship",
        },
        { id: "rock", name: "Rock", description: "", type: "misc" },
        {
          id: "sword",
          name: "Sword",
          description: "",
          type: "weapon",
          equipSlot: "mainHand",
          damage: "1d8",
        },
      ],
    }),
  };
  session.characters.ally = character("ally", "Ally", { current: 9, max: 10 });
  const sessions = new Map<string, SessionState>([["s1", session]]);
  const publish = vi.fn();
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks: createWorldPackManagerDouble(),
    getRules: async () => getDefaultRulesContext(),
    eventBus: {
      publish,
      subscribe: vi.fn(() => () => {}),
      psubscribe: vi.fn(() => () => {}),
    },
  };
  const saved = () => sessions.get("s1")!;
  const items = () => saved().characters.pc.inventory!.items.map((item) => item.id);
  const eventTypes = () => publish.mock.calls.map(([, event]) => event.type as string);
  return { ctx, saved, items, eventTypes };
}

const use = (itemId: string, targetCharacterId?: string) => ({
  sessionId: "s1",
  characterId: "pc",
  itemId,
  ...(targetCharacterId ? { targetCharacterId } : {}),
});

describe("use_item healing", () => {
  it("heals the full amount below max and consumes the potion", async () => {
    const { ctx, saved, items, eventTypes } = setup({ current: 4, max: 10 });
    const result = await useItemTool.handler(use("potion"), ctx);

    expect(result.effect).toMatchObject({ type: "healing", healAmount: 5 });
    expect(saved().characters.pc.hp).toEqual({ current: 9, max: 10 });
    expect(result.item).toMatchObject({ usesRemaining: 0, depleted: true });
    expect(items()).not.toContain("potion");
    expect(eventTypes()).toContain("CHARACTER_UPDATED");
  });

  it("caps healing at max HP and reports only what was healed", async () => {
    const { ctx, saved } = setup({ current: 8, max: 10 });
    const result = await useItemTool.handler(use("potion"), ctx);

    expect(result.effect).toMatchObject({ type: "healing", healAmount: 2 });
    expect(saved().characters.pc.hp.current).toBe(10);
  });

  it("heals another character when targeted", async () => {
    const { ctx, saved } = setup({ current: 4, max: 10 });
    const result = await useItemTool.handler(use("potion", "ally"), ctx);

    expect(result.target).toEqual({ characterId: "ally", characterName: "Ally" });
    expect(result.effect).toMatchObject({ type: "healing", healAmount: 1 });
    expect(saved().characters.ally.hp.current).toBe(10);
    expect(saved().characters.pc.hp.current).toBe(4);
  });

  it("heals nothing at full HP and emits no character update", async () => {
    const { ctx, saved, eventTypes } = setup({ current: 10, max: 10 });
    const result = await useItemTool.handler(use("potion"), ctx);

    expect(result.effect).toMatchObject({ type: "healing", healAmount: 0 });
    expect(saved().characters.pc.hp.current).toBe(10);
    expect(eventTypes()).not.toContain("CHARACTER_UPDATED");
  });
});

describe("use_item effects", () => {
  it("applies a consumable's generic effect without touching HP", async () => {
    const { ctx, saved, items } = setup({ current: 4, max: 10 });
    const result = await useItemTool.handler(use("salve"), ctx);

    expect(result.effect).toEqual({
      type: "effect",
      description: "Wakes the unconscious",
      effectApplied: "Wakes the unconscious",
    });
    expect(saved().characters.pc.hp.current).toBe(4);
    expect(items()).not.toContain("salve");
  });

  it("uses a usable non-consumable for its effect", async () => {
    const { ctx, saved } = setup({ current: 4, max: 10 });
    const result = await useItemTool.handler(use("lantern"), ctx);

    expect(result.effect).toMatchObject({ type: "effect", effectApplied: "Signals the ship" });
    expect(result.item).toMatchObject({ id: "lantern", name: "Signal Lantern" });
    expect(saved().characters.pc.hp.current).toBe(4);
  });
});

describe("use_item refusals", () => {
  it("refuses a simple item that isn't usable", async () => {
    const { ctx, items } = setup();
    await expect(useItemTool.handler(use("rock"), ctx)).rejects.toThrow(
      "Item 'Rock' is not usable"
    );
    expect(items()).toContain("rock");
  });

  it("refuses an item that isn't a consumable", async () => {
    const { ctx, items } = setup();
    await expect(useItemTool.handler(use("sword"), ctx)).rejects.toThrow(
      "Item 'Sword' is not a consumable"
    );
    expect(items()).toContain("sword");
  });
});
