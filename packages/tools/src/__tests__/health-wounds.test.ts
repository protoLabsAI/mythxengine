/**
 * The tools under the Health and Wounds model (#786): attack,
 * damage_character, apply_damage and heal_character go through one damage
 * path; wound tables roll on the session RNG; new characters and inline
 * enemies start their Wounds from the world. Tables are placeholders.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  Enemy,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { applyDamageTool, ApplyDamageInputSchema } from "../combat/apply-damage.js";
import { startCombatTool, StartCombatInputSchema } from "../combat/start-combat.js";
import { damageCharacterTool, DamageCharacterInputSchema } from "../characters/damage-character.js";
import { healCharacterTool, HealCharacterInputSchema } from "../characters/heal-character.js";
import { createCharacterTool, CreateCharacterInputSchema } from "../characters/create-character.js";
import {
  resistConsequenceTool,
  ResistConsequenceInputSchema,
} from "../stress/resist-consequence.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

/** Two wound tables: "gunshot" rolls 1d10, "sure" always rolls 1. */
const wounds = (): RulesContext =>
  createRulesContext({
    mechanics: {
      health: {
        model: "health_wounds",
        maxWounds: 2,
        woundTables: {
          gunshot: {
            entries: [
              { min: 1, max: 9, result: "Flesh wound" },
              { min: 10, max: 10, result: "Through the lung", deathSave: true },
            ],
          },
          sure: { dice: "d1", entries: [{ min: 1, max: 1, result: "Grazed" }] },
        },
        defaultDamageType: "gunshot",
      },
    },
  });

function gunner(damage = 12, damageType?: string): Enemy {
  return {
    id: "gunner",
    name: "Gunner",
    description: "",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 10, max: 10 },
    conditions: [],
    attacks: [
      {
        name: "Rifle",
        damage: `d1+${damage - 1}`,
        ability: "STR",
        ...(damageType && { damageType }),
      },
    ],
    armor: 0,
    threat: "standard",
  };
}

function target(hp = 5, woundsTaken = 0): Enemy {
  return {
    ...gunner(),
    id: "thing",
    name: "The Thing",
    attacks: [],
    hp: { current: hp, max: 10 },
    wounds: { current: woundsTaken, max: 2 },
  };
}

function pc(hp = 5, woundsTaken?: number): Character {
  return {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: hp, max: 10 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    archetypeId: "test",
    equipment: { weapons: [], armor: null, gear: [] },
    ...(woundsTaken === undefined ? {} : { wounds: { current: woundsTaken, max: 2 } }),
  };
}

function setup(
  rules: RulesContext,
  options: { seed?: number; attacker?: Enemy; defender?: Enemy; character?: Character | null } = {}
) {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed: options.seed ?? 1, cursor: 0 },
    seq: 0,
    characters: options.character === null ? {} : { pc: options.character ?? pc() },
    npcs: {},
    enemies: {
      gunner: options.attacker ?? gunner(),
      thing: options.defender ?? target(),
    },
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
  } as unknown as SessionState;
  const sessions = new Map<string, SessionState>([["s1", session]]);
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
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
  return { ctx, saved: () => sessions.get("s1")! };
}

const shoot = (defenderId = "thing") =>
  AttackInputSchema.parse({ sessionId: "s1", attackerId: "gunner", defenderId });

/** First session seed whose first attack has the given outcome. */
async function seedFor(outcome = "success"): Promise<number> {
  for (let seed = 1; seed <= 400; seed++) {
    const { ctx } = setup(getDefaultRulesContext(), { seed });
    if ((await attackTool.handler(shoot(), ctx)).outcome === outcome) return seed;
  }
  throw new Error(`no ${outcome} seed in range`);
}
const hittingSeed = () => seedFor("success");

describe("attack with Health and Wounds", () => {
  it("deals a Wound past 0 Health, resets Health and carries the excess", async () => {
    const seed = await hittingSeed();
    const { ctx, saved } = setup(wounds(), { seed });
    const envelope = await attackTool.handler(shoot(), ctx);

    // 5 Health, 12 damage: a Wound, then 7 off a fresh 10
    expect(saved().enemies.thing.hp.current).toBe(3);
    expect(saved().enemies.thing.wounds).toEqual({ current: 1, max: 2 });
    expect(envelope.result.defenderWounds).toEqual({ current: 1, max: 2 });
    expect(envelope.result.woundsTaken).toHaveLength(1);
    expect(envelope.result.woundsTaken![0]).toMatchObject({ damageType: "gunshot" });
    expect(envelope.state_delta.wounds_gained).toBe(1);
    expect(envelope.state_delta.hp_delta).toBe(-12);
    expect(envelope.result.defeated).toBe(false);
    expect(envelope.summary).toMatch(/\(1 wound/);
  });

  it("uses the weapon's damage type for the wound table", async () => {
    const seed = await hittingSeed();
    const { ctx } = setup(wounds(), { seed, attacker: gunner(12, "sure") });
    const envelope = await attackTool.handler(shoot(), ctx);
    expect(envelope.result.woundsTaken).toEqual([
      { damageType: "sure", roll: 1, result: "Grazed", deathSave: false },
    ]);
  });

  it("downs the defender at max Wounds and calls for a death save", async () => {
    const seed = await hittingSeed();
    const { ctx, saved } = setup(wounds(), { seed, defender: target(5, 1) });
    const envelope = await attackTool.handler(shoot(), ctx);

    expect(saved().enemies.thing.wounds).toEqual({ current: 2, max: 2 });
    expect(saved().enemies.thing.hp.current).toBe(0);
    expect(envelope.result.defeated).toBe(true);
    expect(envelope.result.deathSaveRequired).toBe(true);
    expect(envelope.state_delta.death_save_required).toBe(true);
    expect(envelope.summary).toMatch(/death save/);
  });

  it("floors HP at 0 with no Wounds in the default world", async () => {
    const seed = await hittingSeed();
    const { ctx, saved } = setup(getDefaultRulesContext(), { seed });
    const envelope = await attackTool.handler(shoot(), ctx);
    expect(saved().enemies.thing.hp.current).toBe(0);
    expect(saved().enemies.thing.wounds).toEqual({ current: 0, max: 2 });
    expect(envelope.result.woundsTaken).toBeUndefined();
    expect(envelope.state_delta.hp_delta).toBe(-5);
    expect(envelope.result.defeated).toBe(true);
  });
});

describe("damage_character and apply_damage", () => {
  it("deals Wounds from damage, and directly, rolling the table on the session RNG", async () => {
    const { ctx, saved } = setup(wounds(), { character: pc(5, 0) });
    const out = await damageCharacterTool.handler(
      DamageCharacterInputSchema.parse({ sessionId: "s1", characterId: "pc", amount: 6 }),
      ctx
    );
    expect(out.hp).toEqual({ previous: 5, current: 9, max: 10 });
    expect(out.wounds).toEqual({ previous: 0, current: 1, max: 2 });
    expect(out.woundsTaken).toHaveLength(1);
    expect(saved().rng.cursor).toBeGreaterThan(0);

    const direct = await damageCharacterTool.handler(
      DamageCharacterInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        amount: 0,
        wounds: 1,
        damageType: "sure",
      }),
      ctx
    );
    // Max Wounds: down, with Health 0
    expect(direct.hp.current).toBe(0);
    expect(direct.wounds).toEqual({ previous: 1, current: 2, max: 2 });
    expect(direct.woundsTaken).toEqual([
      { damageType: "sure", roll: 1, result: "Grazed", deathSave: false },
    ]);
    expect(direct.deathSaveRequired).toBe(true);
    expect(direct.defeated).toBe(true);
  });

  it("refuses a call with no damage and no wounds", async () => {
    const { ctx } = setup(wounds());
    await expect(
      damageCharacterTool.handler(
        DamageCharacterInputSchema.parse({ sessionId: "s1", characterId: "pc", amount: 0 }),
        ctx
      )
    ).rejects.toThrow(/amount of damage, a number of wounds/);
  });

  it("apply_damage deals Wounds to an enemy", async () => {
    const { ctx, saved } = setup(wounds());
    const out = await applyDamageTool.handler(
      ApplyDamageInputSchema.parse({ sessionId: "s1", targetId: "thing", amount: 5 }),
      ctx
    );
    expect(out.wounds).toEqual({ previous: 0, current: 1, max: 2 });
    expect(saved().enemies.thing.hp.current).toBe(10);
  });

  it("leaves the default world's HP floor and output alone", async () => {
    const { ctx, saved } = setup(getDefaultRulesContext());
    const out = await damageCharacterTool.handler(
      DamageCharacterInputSchema.parse({ sessionId: "s1", characterId: "pc", amount: 9 }),
      ctx
    );
    expect(out).toEqual({
      character: "Vasquez",
      amount: 5,
      hp: { previous: 5, current: 0, max: 10 },
      defeated: true,
    });
    expect(saved().characters.pc.wounds).toBeUndefined();
    expect(saved().rng.cursor).toBe(0);
  });
});

describe("healing and starting Wounds", () => {
  it("heal_character treats Wounds", async () => {
    const { ctx, saved } = setup(wounds(), { character: pc(4, 2) });
    const out = await healCharacterTool.handler(
      HealCharacterInputSchema.parse({ sessionId: "s1", characterId: "pc", amount: 3, wounds: 1 }),
      ctx
    );
    expect(out.hp.current).toBe(7);
    expect(out.wounds).toEqual({ previous: 2, current: 1, max: 2 });
    expect(saved().characters.pc.wounds?.current).toBe(1);
  });

  it("create_character and start_combat start Wounds from the world", async () => {
    const { ctx, saved } = setup(wounds(), { character: null });
    await createCharacterTool.handler(
      CreateCharacterInputSchema.parse({ sessionId: "s1", id: "pc", name: "Vasquez" }),
      ctx
    );
    expect(saved().characters.pc.wounds).toEqual({ current: 0, max: 2 });
    await createCharacterTool.handler(
      CreateCharacterInputSchema.parse({ sessionId: "s1", id: "vet", name: "Vet", maxWounds: 3 }),
      ctx
    );
    expect(saved().characters.vet.wounds).toEqual({ current: 0, max: 3 });

    await startCombatTool.handler(
      StartCombatInputSchema.parse({
        sessionId: "s1",
        characterIds: ["pc"],
        enemies: [{ id: "horror", name: "Horror", hp: 20, maxWounds: 4, attacks: [] }],
      }),
      ctx
    );
    expect(saved().enemies.horror.wounds).toEqual({ current: 0, max: 4 });
  });

  it("starts no Wounds in the default world", async () => {
    const { ctx, saved } = setup(getDefaultRulesContext(), { character: null });
    await createCharacterTool.handler(
      CreateCharacterInputSchema.parse({ sessionId: "s1", id: "pc", name: "Vasquez" }),
      ctx
    );
    expect(saved().characters.pc.wounds).toBeUndefined();
  });
});

describe("the review's paths", () => {
  it("wounds a graze and a crit too", async () => {
    for (const outcome of ["partial", "critical_success"]) {
      const seed = await seedFor(outcome);
      // 20 damage on 5 Health: a graze halves it, a crit doubles it
      const { ctx, saved } = setup(wounds(), { seed, attacker: gunner(20) });
      const envelope = await attackTool.handler(shoot(), ctx);
      expect(envelope.outcome).toBe(outcome);
      expect(envelope.result.woundsTaken?.length).toBeGreaterThan(0);
      expect(saved().enemies.thing.wounds!.current).toBe(envelope.result.woundsTaken!.length);
    }
  });

  it("takes the wound table from a weapon property", async () => {
    const seed = await hittingSeed();
    const attacker = gunner(12);
    attacker.attacks[0].properties = ["Sure"];
    const { ctx } = setup(wounds(), { seed, attacker });
    const envelope = await attackTool.handler(shoot(), ctx);
    expect(envelope.result.woundsTaken![0].damageType).toBe("sure");
  });

  it("resist_consequence reports the Wounds its damage deals", async () => {
    const { ctx, saved } = setup(wounds(), { character: pc(5, 0) });
    const envelope = await resistConsequenceTool.handler(
      ResistConsequenceInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        severity: "minor",
        resistAbility: "CON",
        damage: { amount: 30 },
      }),
      ctx
    );
    const delta = envelope.state_delta;
    // Whatever the resist did, the damage that landed dealt Wounds
    expect(delta.consequence_damage!.hp_delta).toBe(-Math.min(delta.consequence_damage!.final, 15));
    expect(delta.wounds?.current).toBe(saved().characters.pc.wounds!.current);
    expect(delta.wounds_taken?.length).toBe(delta.wounds!.current);
  });

  it("zeroes Health when direct Wounds reach the max", async () => {
    const { ctx, saved } = setup(wounds(), { character: pc(7, 1) });
    const out = await damageCharacterTool.handler(
      DamageCharacterInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        amount: 0,
        wounds: 1,
      }),
      ctx
    );
    expect(out.defeated).toBe(true);
    expect(out.hp.current).toBe(0);
    expect(saved().characters.pc.hp.current).toBe(0);
  });

  it("refuses Health for a character at max Wounds until a Wound is treated", async () => {
    const { ctx, saved } = setup(wounds(), { character: pc(0, 2) });
    const heal = (input: Record<string, unknown>) =>
      healCharacterTool.handler(
        HealCharacterInputSchema.parse({ sessionId: "s1", characterId: "pc", ...input }),
        ctx
      );
    await expect(heal({ amount: 5 })).rejects.toThrow(/at max Wounds: treat a Wound/);
    expect(saved().characters.pc.wounds?.current).toBe(2);
    const out = await heal({ amount: 5, wounds: 1 });
    expect(out.wounds).toEqual({ previous: 2, current: 1, max: 2 });
    expect(out.hp.current).toBe(5);
  });

  it("refuses Wounds in a world without them", async () => {
    const { ctx } = setup(getDefaultRulesContext());
    await expect(
      damageCharacterTool.handler(
        DamageCharacterInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          amount: 0,
          wounds: 1,
        }),
        ctx
      )
    ).rejects.toThrow(/This world has no Wounds/);
    await expect(
      healCharacterTool.handler(
        HealCharacterInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          amount: 0,
          wounds: 1,
        }),
        ctx
      )
    ).rejects.toThrow(/This world has no Wounds/);
  });
});
