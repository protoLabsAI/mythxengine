import { describe, expect, it, vi } from "vitest";
import {
  CharacterInventorySchema,
  createEmptySession,
  type Character,
  type ToolContext,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { AddItemInputSchema, addItemTool } from "../inventory/add-item.js";
import { useItemTool } from "../inventory/use-item.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function setup() {
  const session = createEmptySession("s1", "Test");
  const character: Character = {
    id: "pc",
    name: "Hero",
    archetypeId: "test",
    abilities: {},
    hp: { current: 10, max: 10 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    inventory: CharacterInventorySchema.parse({
      mode: "itemized",
      weight: { current: 0, max: 100 },
    }),
  };
  session.characters.pc = character;
  const sessions = new Map([["s1", session]]);
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks: createWorldPackManagerDouble(
      new Map([
        [
          "pack",
          {
            items: {
              stim: {
                id: "stim",
                name: "Stim",
                description: "",
                kind: "consumable",
                stackable: true,
                weight: 2,
                consumable: { uses: 3, effect: "Refresh", effectDescription: "Refresh" },
              },
            },
          },
        ],
      ])
    ),
    getRules: async () => getDefaultRulesContext(),
    eventBus: {
      publish: vi.fn(),
      subscribe: vi.fn(() => () => {}),
      psubscribe: vi.fn(() => () => {}),
    },
  };
  // Persist inventory through its real schema and JSON, replacing references on every read.
  const save = ctx.sessions.save;
  ctx.sessions.save = vi.fn(async (state) => {
    state.characters.pc.inventory = CharacterInventorySchema.parse(
      JSON.parse(JSON.stringify(state.characters.pc.inventory))
    );
    await save(state);
    sessions.set("s1", structuredClone(state));
  });
  return { ctx, inventory: () => sessions.get("s1")!.characters.pc.inventory! };
}

describe("consumable stacks", () => {
  it.each(["pack", "custom"])(
    "preserves capacity, quantity and weight from %s creation through six uses",
    async (source) => {
      const { ctx, inventory } = setup();
      const added = await addItemTool.handler(
        AddItemInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          quantity: 2,
          ...(source === "pack"
            ? { worldPackId: "pack", templateId: "stim" }
            : {
                customItem: { type: "consumable", name: "Stim", uses: 3, weight: 2 },
              }),
        }),
        ctx
      );
      expect(inventory().items[0]).toMatchObject({ uses: 3, maxUses: 3, quantity: 2 });
      for (const [uses, quantity, weight] of [
        [2, 2, 4],
        [1, 2, 4],
        [3, 1, 2],
        [2, 1, 2],
        [1, 1, 2],
        [0, 0, 0],
      ]) {
        const result = await useItemTool.handler(
          { sessionId: "s1", characterId: "pc", itemId: added.item.id },
          ctx
        );
        expect(result.item).toMatchObject({ usesRemaining: uses, depleted: quantity === 0 });
        expect(inventory().weight?.current).toBe(weight);
        if (quantity) expect(inventory().items[0]).toMatchObject({ uses, maxUses: 3, quantity });
        else expect(inventory().items).toEqual([]);
      }
    }
  );

  it("keeps default one-use stacks and removes the final unit", async () => {
    const { ctx, inventory } = setup();
    const added = await addItemTool.handler(
      AddItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        quantity: 2,
        customItem: { type: "consumable", name: "Potion", weight: 2 },
      }),
      ctx
    );
    const input = { sessionId: "s1", characterId: "pc", itemId: added.item.id };
    expect((await useItemTool.handler(input, ctx)).item).toMatchObject({
      usesRemaining: 1,
      depleted: false,
    });
    expect(inventory().items[0]).toMatchObject({ uses: 1, maxUses: 1, quantity: 1 });
    expect(inventory().weight?.current).toBe(2);
    expect((await useItemTool.handler(input, ctx)).item.depleted).toBe(true);
    expect(inventory().items).toEqual([]);
    expect(inventory().weight?.current).toBe(0);
  });

  it("rejects contradictory explicit custom capacity before storage", () => {
    expect(() =>
      AddItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        customItem: { type: "consumable", name: "Stim", uses: 3, maxUses: 1 },
      })
    ).toThrow("maxUses must be at least uses");
  });

  it("retains an explicit custom capacity greater than remaining uses", async () => {
    const { ctx, inventory } = setup();
    await addItemTool.handler(
      AddItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        customItem: { type: "consumable", name: "Stim", uses: 2, maxUses: 3 },
      }),
      ctx
    );
    expect(inventory().items[0]).toMatchObject({ uses: 2, maxUses: 3 });
  });
});
