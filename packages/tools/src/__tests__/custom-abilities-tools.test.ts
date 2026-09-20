/**
 * Tool inputs take any world's abilities (#780): ids and score records are
 * strings/records at the schema, then checked against the session's world
 * rules when the tool runs.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  AbilityDefinition,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { createCharacterTool, CreateCharacterInputSchema } from "../characters/create-character.js";
import { startCombatTool, StartCombatInputSchema } from "../combat/start-combat.js";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import {
  resistConsequenceTool,
  ResistConsequenceInputSchema,
} from "../stress/resist-consequence.js";
import {
  addCombatConditionTool,
  AddCombatConditionInputSchema,
} from "../combat/add-combat-condition.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

const score = (id: string, name: string, category: "stat" | "save"): AbilityDefinition => ({
  id,
  name,
  description: "",
  minValue: 0,
  maxValue: 100,
  defaultValue: 30,
  category,
});

/** A d100 horror world: four stats and three saves, 0–100. */
const horror = () =>
  createRulesContext({
    abilities: {
      replace: [
        score("STR", "Strength", "stat"),
        score("SPD", "Speed", "stat"),
        score("INT", "Intellect", "stat"),
        score("CMB", "Combat", "stat"),
        score("SAN", "Sanity", "save"),
        score("FEAR", "Fear", "save"),
        score("BODY", "Body", "save"),
      ],
    },
  });

const sheet = { STR: 35, SPD: 40, INT: 45, CMB: 30, SAN: 25, FEAR: 30, BODY: 28 };

function setup(rules: RulesContext) {
  const sessions = new Map<string, SessionState>();
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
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
  };
  const create = (abilities?: Record<string, number>) =>
    createCharacterTool.handler(
      CreateCharacterInputSchema.parse({ sessionId: "s1", id: "pc", name: "Vasquez", abilities }),
      ctx
    );
  return { ctx, sessions, create };
}

describe("create_character", () => {
  it("accepts a full custom sheet", async () => {
    const { sessions, create } = setup(horror());
    await create(sheet);
    expect(sessions.get("s1")?.characters.pc.abilities).toEqual(sheet);
  });

  it("starts at the world's defaults without a sheet", async () => {
    const { sessions, create } = setup(horror());
    await create();
    expect(sessions.get("s1")?.characters.pc.abilities).toEqual({
      STR: 30,
      SPD: 30,
      INT: 30,
      CMB: 30,
      SAN: 30,
      FEAR: 30,
      BODY: 30,
    });
  });

  it("rejects unknown, missing and out-of-range scores, listing each", async () => {
    const { create } = setup(horror());
    const { BODY: _missing, ...rest } = sheet;
    await expect(create({ ...rest, AGI: 2, SAN: 120 })).rejects.toThrow(
      "Invalid abilities for Vasquez: SAN 120 is outside 0..100; unknown ability AGI; missing BODY."
    );
  });

  it("takes a sheet's ids in any case, storing the world's", async () => {
    const { sessions, create } = setup(horror());
    await create(Object.fromEntries(Object.entries(sheet).map(([k, v]) => [k.toLowerCase(), v])));
    expect(sessions.get("s1")?.characters.pc.abilities).toEqual(sheet);
  });

  it("still takes the default four in the default world", async () => {
    const { sessions, create } = setup(getDefaultRulesContext());
    await create({ STR: 2, AGI: 1, WIT: 0, CON: -1 });
    expect(sessions.get("s1")?.characters.pc.abilities.STR).toBe(2);
    await expect(
      setup(getDefaultRulesContext()).create({ STR: 2, AGI: 1, WIT: 0, CON: 9 })
    ).rejects.toThrow(/CON 9 is outside -5\.\.5/);
  });
});

describe("tools that name an ability", () => {
  it("roll_test rolls a custom ability, and rejects one the world lacks", async () => {
    const { ctx, create } = setup(horror());
    await create(sheet);
    const envelope = await rollTestTool.handler(
      RollTestInputSchema.parse({ sessionId: "s1", characterId: "pc", ability: "SAN" }),
      ctx
    );
    expect(envelope.result.ability).toBe("SAN");
    await expect(
      rollTestTool.handler(
        RollTestInputSchema.parse({ sessionId: "s1", characterId: "pc", ability: "WIT" }),
        ctx
      )
    ).rejects.toThrow(/Unknown ability "WIT"/);
  });

  it("roll_test takes an ability id in any case", async () => {
    const { ctx, create } = setup(horror());
    await create(sheet);
    const envelope = await rollTestTool.handler(
      RollTestInputSchema.parse({ sessionId: "s1", characterId: "pc", ability: "san" }),
      ctx
    );
    expect(envelope.result.ability).toBe("SAN");
    expect(envelope.result.modifiers.ability).toBe(25);
  });

  it("resist_consequence rejects an ability the world lacks", async () => {
    const { ctx, create } = setup(horror());
    await create(sheet);
    await expect(
      resistConsequenceTool.handler(
        ResistConsequenceInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          severity: "minor",
          resistAbility: "CON",
        }),
        ctx
      )
    ).rejects.toThrow(/Unknown ability "CON"\. This world's abilities are: STR, SPD/);
  });

  it("start_combat takes inline enemies with custom scores, and checks them", async () => {
    const { ctx, sessions, create } = setup(horror());
    await create(sheet);
    await startCombatTool.handler(
      StartCombatInputSchema.parse({
        sessionId: "s1",
        characterIds: ["pc"],
        enemies: [{ id: "thing", name: "The Thing", hp: 20, abilities: sheet, attacks: [] }],
      }),
      ctx
    );
    expect(sessions.get("s1")?.enemies.thing.abilities).toEqual(sheet);

    const second = setup(horror());
    await second.create(sheet);
    await expect(
      startCombatTool.handler(
        StartCombatInputSchema.parse({
          sessionId: "s1",
          characterIds: ["pc"],
          enemies: [{ name: "Wrong Sheet", hp: 5, abilities: { STR: 1 }, attacks: [] }],
        }),
        second.ctx
      )
    ).rejects.toThrow(/Invalid abilities for Wrong Sheet: .*missing SPD/);
  });

  it("add_combat_condition stores an ability effect under the world's id", async () => {
    const { ctx, sessions, create } = setup(horror());
    await create(sheet);
    await addCombatConditionTool.handler(
      AddCombatConditionInputSchema.parse({
        sessionId: "s1",
        targetId: "pc",
        condition: {
          id: "shaken",
          name: "Shaken",
          description: "",
          duration: 3,
          effects: [{ type: "MODIFY_ABILITY", ability: "fear", amount: -10 }],
        },
      }),
      ctx
    );
    expect(sessions.get("s1")?.characters.pc.conditions[0].effects).toEqual([
      { type: "MODIFY_ABILITY", ability: "FEAR", amount: -10 },
    ]);
  });

  it("add_combat_condition rejects an ability effect the world lacks", async () => {
    const { ctx, create } = setup(horror());
    await create(sheet);
    await expect(
      addCombatConditionTool.handler(
        AddCombatConditionInputSchema.parse({
          sessionId: "s1",
          targetId: "pc",
          condition: {
            id: "shaken",
            name: "Shaken",
            description: "",
            duration: 3,
            effects: [{ type: "MODIFY_ABILITY", ability: "WIT", amount: -10 }],
          },
        }),
        ctx
      )
    ).rejects.toThrow(/Unknown ability "WIT"/);
  });
});
