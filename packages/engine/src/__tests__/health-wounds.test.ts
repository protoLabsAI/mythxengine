/**
 * Health and Wounds (#786): damage past Health deals a Wound, resets
 * Health and carries the excess over; Wounds stop at max; wound tables
 * are rolled by damage type. The tables here are placeholders.
 */

import { describe, it, expect } from "vitest";
import {
  BASE_HEALTH,
  resolveRules,
  validateRulesConfig,
  type HealthConfig,
} from "@mythxengine/types";
import {
  applyHealthDamage,
  applyWounds,
  ensureWoundTrack,
  rollWound,
  type HealthTarget,
} from "../resolution/health.js";
import { createRNG } from "../rng/index.js";

const WORLD: HealthConfig = {
  ...BASE_HEALTH,
  model: "health_wounds",
  maxWounds: 3,
  woundTables: {
    blunt: {
      entries: [
        { min: 1, max: 5, result: "Bruised" },
        { min: 6, max: 9, result: "Broken bone" },
        { min: 10, max: 10, result: "Skull fracture", deathSave: true },
      ],
    },
    // Its own dice: always 1
    sure: { dice: "d1", entries: [{ min: 1, max: 1, result: "Sure thing" }] },
  },
  defaultDamageType: "blunt",
};

const target = (current: number, wounds?: number): HealthTarget => ({
  hp: { current, max: 10 },
  ...(wounds === undefined ? {} : { wounds: { current: wounds, max: 3 } }),
});

describe("health config defaults", () => {
  it("keeps plain HP", () => {
    expect(resolveRules(undefined).mechanics.health).toEqual({
      model: "hp",
      maxWounds: 2,
      woundDice: "1d10",
      woundTables: {},
    });
    expect(ensureWoundTrack(target(10))).toEqual({ current: 0, max: 2 });
    expect(ensureWoundTrack(target(10), WORLD)).toEqual({ current: 0, max: 3 });
  });
});

describe("applyHealthDamage", () => {
  it("takes damage below Health off Health", () => {
    expect(applyHealthDamage(target(10, 0), 4, WORLD)).toMatchObject({
      health: { previous: 10, current: 6, max: 10 },
      wounds: { previous: 0, current: 0, max: 3 },
      woundsGained: 0,
      atMaxWounds: false,
      absorbed: 4,
    });
  });

  it("deals a Wound at 0 Health, resets Health and carries the excess", () => {
    // 6 Health, 9 damage: a Wound, then 3 off a fresh 10
    expect(applyHealthDamage(target(6, 0), 9, WORLD)).toMatchObject({
      health: { current: 7 },
      wounds: { current: 1 },
      woundsGained: 1,
    });
    // Exactly 0 Health is a Wound too
    expect(applyHealthDamage(target(6, 0), 6, WORLD)).toMatchObject({
      health: { current: 10 },
      woundsGained: 1,
    });
  });

  it("keeps dealing Wounds while the excess reaches Health again", () => {
    // 5 + 10 + 3: two Wounds, 7 Health left
    expect(applyHealthDamage(target(5, 0), 18, WORLD)).toMatchObject({
      health: { current: 7 },
      wounds: { current: 2 },
      woundsGained: 2,
      atMaxWounds: false,
    });
  });

  it("stops at max Wounds with 0 Health, and reports what landed", () => {
    expect(applyHealthDamage(target(5, 1), 100, WORLD)).toMatchObject({
      health: { current: 0 },
      wounds: { current: 3 },
      woundsGained: 2,
      atMaxWounds: true,
      absorbed: 15,
    });
  });

  it("deals no more Wounds to a target already at max", () => {
    expect(applyHealthDamage(target(4, 3), 9, WORLD)).toMatchObject({
      health: { current: 0 },
      woundsGained: 0,
      atMaxWounds: true,
      absorbed: 4,
    });
  });
});

describe("applyWounds", () => {
  it("deals Wounds directly, stopping at max", () => {
    expect(applyWounds(target(10, 1), 1, WORLD)).toEqual({
      wounds: { previous: 1, current: 2, max: 3 },
      woundsGained: 1,
      atMaxWounds: false,
    });
    expect(applyWounds(target(10, 2), 5, WORLD)).toMatchObject({
      woundsGained: 1,
      atMaxWounds: true,
    });
  });
});

describe("rollWound", () => {
  it("rolls the table for the damage type, with its own dice", () => {
    expect(rollWound(WORLD, "sure", createRNG(1))).toEqual({
      damageType: "sure",
      dice: "d1",
      roll: 1,
      entry: { min: 1, max: 1, result: "Sure thing" },
    });
  });

  it("uses the world's dice and default type, and finds the matching row", () => {
    const wound = rollWound(WORLD, undefined, createRNG(3))!;
    expect(wound.damageType).toBe("blunt");
    expect(wound.dice).toBe("1d10");
    const row = WORLD.woundTables.blunt.entries.find(
      (e) => wound.roll >= e.min && wound.roll <= e.max
    );
    expect(wound.entry).toEqual(row);
  });

  it("matches a type in any case, and falls back to the default type's table", () => {
    expect(rollWound(WORLD, "SURE", createRNG(1))?.damageType).toBe("sure");
    expect(rollWound(WORLD, "acid", createRNG(1))?.damageType).toBe("blunt");
  });

  it("returns nothing when neither the type nor a default has a table", () => {
    const noDefault = { ...WORLD, defaultDamageType: undefined };
    expect(rollWound(noDefault, "acid", createRNG(1))).toBeUndefined();
    expect(rollWound(noDefault, undefined, createRNG(1))).toBeUndefined();
  });
});

describe("validateRulesConfig for wound tables", () => {
  const check = (health: Partial<HealthConfig>, customTests?: string[]) =>
    validateRulesConfig({
      mechanics: { health: { model: "health_wounds", ...health } },
      ...(customTests && {
        customTests: {
          tests: customTests.map((id) => ({
            id,
            name: id,
            description: "",
            triggers: ["manual"],
            roll: { dice: "d10" },
            outcomes: { success: { description: "ok" } },
          })),
        },
      }),
    });

  it("accepts tables that cover their dice exactly once", () => {
    expect(check({ woundTables: WORLD.woundTables, defaultDamageType: "blunt" })).toEqual([]);
  });

  it("rejects gaps, overlaps and bad dice", () => {
    const row = (min: number, max: number) => ({ min, max, result: "x" });
    expect(check({ woundTables: { gap: { entries: [row(1, 5), row(7, 10)] } } })).toEqual([
      "Wound table gap: a roll of 6 matches no row",
    ]);
    expect(check({ woundTables: { overlap: { entries: [row(1, 6), row(6, 10)] } } })).toEqual([
      "Wound table overlap: a roll of 6 matches 2 rows",
    ]);
    expect(check({ woundDice: "lots" })).toContain(
      'mechanics.health.woundDice "lots" is not a dice expression'
    );
  });

  it("rejects a default type without a table, and a death save that isn't a test", () => {
    expect(check({ defaultDamageType: "acid", deathSaveTestId: "death" })).toEqual([
      "mechanics.health.defaultDamageType acid has no wound table",
      "mechanics.health.deathSaveTestId death is not a custom test",
    ]);
    expect(check({ deathSaveTestId: "death" }, ["death"])).toEqual([]);
  });
});
