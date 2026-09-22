/**
 * Broken armor has a way back (#824).
 *
 * #787 made armor a threshold that breaks, and breaking zeroed the fields
 * combat reads. Nothing wrote them again: not rest, not buying and
 * equipping new armor, not any character tool. A PC whose armor broke
 * fought at 0 for the rest of the campaign.
 *
 * What makes the way back work is that combat reads the armor a character
 * *wears*, so equipping replaces and repairing restores — and that a pack
 * item becomes an inventory item on the way in, since pack armor never
 * reached combat at all.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { equippedArmorValue } from "@mythxengine/types";
import { createRulesContext, type RulesContext } from "@mythxengine/engine";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { repairItemTool } from "../inventory/repair-item.js";
import { packItemToInventoryItem } from "../inventory/pack-item.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

const breaking = () => createRulesContext({ mechanics: { damage: { armorBreaks: true } } });

/** A character wearing one armor item, itemized. */
function armoured(armorValue = 3, broken = false): Character {
  return {
    id: "pc",
    name: "Vasquez",
    archetypeId: "test",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 20, max: 20 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: {
      mode: "itemized",
      items: [
        {
          id: "vest",
          name: "Hard suit",
          description: "",
          type: "armor",
          quantity: 1,
          armorValue,
          ...(broken ? { broken: true } : {}),
        },
      ],
      equipped: {
        mainHand: null,
        offHand: null,
        head: null,
        body: "vest",
        hands: null,
        feet: null,
        accessory1: null,
        accessory2: null,
      },
      maxSlots: 10,
      gold: 0,
      weight: { current: 0, max: 100 },
    },
  } as unknown as Character;
}

function setup(rules: RulesContext, character: Character, seed = 1) {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { pc: character },
    npcs: {},
    enemies: {
      thug: {
        id: "thug",
        name: "Thug",
        description: "",
        abilities: { STR: 5, AGI: 0, WIT: 0, CON: 0 },
        hp: { current: 30, max: 30 },
        conditions: [],
        attacks: [{ name: "Pipe", damage: "d6", ability: "STR" }],
        armor: 0,
        threat: "standard",
      },
    },
    combat: {
      active: true,
      round: 1,
      currentTurnId: "thug",
      combatants: [
        { id: "thug", name: "Thug", isEnemy: true, hp: 30, maxHp: 30, initiative: 10 },
        { id: "pc", name: "Vasquez", isEnemy: false, hp: 20, maxHp: 20, initiative: 5 },
      ],
    },
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
  } as unknown as SessionState;

  const sessions = new Map<string, SessionState>([["s1", session]]);
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => rules),
    eventBus,
    loadedSkills: new Set(["combat-runner"]),
  } as unknown as ToolContext;
  return { ctx, saved: () => sessions.get("s1")! };
}

const hit = AttackInputSchema.parse({ sessionId: "s1", attackerId: "thug", defenderId: "pc" });

describe("armor a character wears", () => {
  it("is what combat reads, not the legacy fields", async () => {
    expect(equippedArmorValue(armoured(3).inventory)).toBe(3);
  });

  it("protects nothing while broken, and again once repaired", async () => {
    expect(equippedArmorValue(armoured(3, true).inventory)).toBe(0);

    const { ctx, saved } = setup(breaking(), armoured(3, true));
    const result = await repairItemTool.handler(
      { sessionId: "s1", characterId: "pc", itemId: "vest" },
      ctx
    );

    expect(result.repaired).toMatchObject({ itemId: "vest", armorValue: 3 });
    const after = saved().characters.pc;
    expect(equippedArmorValue(after.inventory)).toBe(3);
    expect((after.inventory!.items[0] as { broken?: boolean }).broken).toBeUndefined();
  });

  it("is marked broken by a hit that meets it, and keeps its identity", async () => {
    // Seeds until a hit lands hard enough to break a 1-point vest
    for (let seed = 1; seed <= 40; seed++) {
      const { ctx, saved } = setup(breaking(), armoured(1), seed);
      const envelope = await attackTool.handler(hit, ctx);
      if (!envelope.result.armorDestroyed) continue;

      const item = saved().characters.pc.inventory!.items[0] as {
        name: string;
        armorValue: number;
        broken?: boolean;
      };
      // Marked, not zeroed: it can be repaired, and it is still a hard suit
      expect(item.broken).toBe(true);
      expect(item.armorValue).toBe(1);
      expect(item.name).toBe("Hard suit");
      expect(equippedArmorValue(saved().characters.pc.inventory)).toBe(0);
      return;
    }
    throw new Error("no armor-breaking hit in range");
  });

  it("refuses to repair what isn't broken", async () => {
    const { ctx } = setup(breaking(), armoured(3));
    await expect(
      repairItemTool.handler({ sessionId: "s1", characterId: "pc", itemId: "vest" }, ctx)
    ).rejects.toThrow(/isn't broken/);
  });
});

describe("a world pack's item becomes an inventory item", () => {
  it("maps kind to type and carries an armor's value straight through", () => {
    // The pack field is the armor value, not #819's damage reduction —
    // which is why #834 renamed it to say so:
    // feeding it there would count it twice
    const item = packItemToInventoryItem({
      id: "item:vest",
      name: "Hard suit",
      kind: "armor",
      description: "Sealed",
      armor: { armorValue: 2, properties: ["sealed"] },
    });

    expect(item).toMatchObject({
      type: "armor",
      armorValue: 2,
      properties: ["sealed"],
      name: "Hard suit",
    });
    expect((item as { kind?: string }).kind).toBeUndefined();
    // the old name is gone from the pack shape entirely (#834)
    expect((item as { damageReduction?: number }).damageReduction).toBeUndefined();
  });

  it("carries a weapon's damage and a consumable's uses", () => {
    const weapon = packItemToInventoryItem({
      name: "Pulse rifle",
      kind: "weapon",
      weapon: { damage: "d10", ability: "COMBAT", damageType: "energy" },
    });
    expect(weapon).toMatchObject({
      type: "weapon",
      damage: "d10",
      ability: "COMBAT",
      damageType: "energy",
    });

    const stim = packItemToInventoryItem({
      name: "Stim",
      kind: "consumable",
      consumable: { uses: 3, effect: "heal" },
    });
    expect(stim).toMatchObject({ type: "consumable", uses: 3, maxUses: 3, effect: "heal" });
  });

  it("gives an unknown kind a type the inventory understands", () => {
    expect(packItemToInventoryItem({ name: "Oddity", kind: "special" })).toMatchObject({
      type: "misc",
    });
    expect(packItemToInventoryItem({ name: "Nameless" })).toMatchObject({ type: "misc" });
  });
});
