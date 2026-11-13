/**
 * A weapon equipped through the inventory tools arms the character (#812).
 *
 * `attack` read a combatant's `attacks` and the narrative
 * `equipment.weapons` strings, never the itemized inventory, while its
 * "no weapons" error advised add_item / equip_item. An agent following
 * that advice looped on the same error.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext } from "@mythxengine/engine";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import {
  upgradeInventoryTool,
  UpgradeInventoryInputSchema,
} from "../inventory/upgrade-inventory.js";
import { addItemTool, AddItemInputSchema } from "../inventory/add-item.js";
import { equipItemTool, EquipItemInputSchema } from "../inventory/equip-item.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function unarmed(): Character {
  return {
    id: "pc",
    name: "Vasquez",
    archetypeId: "test",
    abilities: { STR: 2, AGI: 1, WIT: 0, CON: 0 },
    hp: { current: 20, max: 20 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    equipment: { weapons: [], armor: null, gear: [] },
  } as unknown as Character;
}

function setup() {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed: 7, cursor: 0 },
    seq: 0,
    characters: { pc: unarmed() },
    npcs: {},
    enemies: {
      thug: {
        id: "thug",
        name: "Thug",
        description: "",
        abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
        hp: { current: 30, max: 30 },
        conditions: [],
        attacks: [],
        armor: 0,
        threat: "standard",
      },
    },
    combat: {
      active: true,
      round: 1,
      currentTurnId: "pc",
      combatants: [
        { id: "pc", name: "Vasquez", isEnemy: false, hp: 20, maxHp: 20, initiative: 10 },
        { id: "thug", name: "Thug", isEnemy: true, hp: 30, maxHp: 30, initiative: 5 },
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
  const rules = createRulesContext({});
  return {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => rules),
    eventBus,
    loadedSkills: new Set(["combat-runner"]),
  } as unknown as ToolContext;
}

const swing = AttackInputSchema.parse({ sessionId: "s1", attackerId: "pc", defenderId: "thug" });

describe("attack with an inventory weapon", () => {
  it("still refuses an unarmed character, with a next step for both transports", async () => {
    const error = await attackTool.handler(swing, setup()).then(
      () => null,
      (e: unknown) => (e as Error).message
    );
    expect(error).toBeTruthy();
    // Frame-GM hot set: roll_test + damage_character are both offered in gameplay.
    expect(error).toMatch(/roll_test and damage_character/);
    // MCP client with the full registry: the inventory tools arm the character (#812),
    // so the error points there too.
    expect(error).toContain("upgrade_inventory");
    expect(error).toContain("add_item");
    expect(error).toContain("equip_item");
  });

  it("swings a weapon armed only through the inventory tools", async () => {
    const ctx = setup();
    await upgradeInventoryTool.handler(
      UpgradeInventoryInputSchema.parse({ sessionId: "s1", characterId: "pc" }),
      ctx
    );
    const added = await addItemTool.handler(
      AddItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        customItem: { type: "weapon", name: "Flare gun", damage: "d10", range: "ranged" },
      }),
      ctx
    );
    await equipItemTool.handler(
      EquipItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        itemId: added.item.id,
        slot: "mainHand",
      }),
      ctx
    );

    const envelope = await attackTool.handler(swing, ctx);
    expect(envelope.result.weapon).toBe("Flare gun");
  });

  it("keeps an item's whole name, parentheses and all", async () => {
    const ctx = setup();
    await upgradeInventoryTool.handler(
      UpgradeInventoryInputSchema.parse({ sessionId: "s1", characterId: "pc" }),
      ctx
    );
    const added = await addItemTool.handler(
      AddItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        customItem: { type: "weapon", name: "Dagger (silver)", damage: "d4" },
      }),
      ctx
    );
    await equipItemTool.handler(
      EquipItemInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        itemId: added.item.id,
        slot: "mainHand",
      }),
      ctx
    );

    const envelope = await attackTool.handler(swing, ctx);
    expect(envelope.result.weapon).toBe("Dagger (silver)");
  });
});
