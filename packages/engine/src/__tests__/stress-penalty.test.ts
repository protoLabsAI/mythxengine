/**
 * Stress as a penalty (#784): the stress tracker's minimum, gains that
 * stop at the max and report the overflow, recovery that stops at the
 * minimum, and stress in custom-test formulas.
 */

import { describe, it, expect } from "vitest";
import {
  BASE_STRESS,
  createStressTracker,
  resolveRules,
  type Character,
  type CustomTestDefinition,
  type StressTracker,
} from "@mythxengine/types";
import {
  changeStress,
  changeStressMinimum,
  ensureStressTracker,
  recoverStress,
  stressFormulaValues,
} from "../resolution/stress.js";
import { resolveCustomTest } from "../rules/custom-test.js";
import { createRulesContext } from "../rules/context.js";
import { createRNG } from "../rng/index.js";

/** A penalty-model world: stress and its minimum start at 2, max 20. */
const PENALTY = {
  model: "penalty",
  startingStress: 2,
  startingMinimum: 2,
  maxStress: 20,
} as const;

function character(stress?: StressTracker): Character {
  return {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 10, max: 10 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    archetypeId: "test",
    equipment: { weapons: [], armor: null, gear: [] },
    ...(stress ? { stress } : {}),
  };
}

describe("stressConfig defaults", () => {
  it("keeps the currency model and a tracker at 0 of 9 with no minimum", () => {
    expect(resolveRules(undefined).mechanics.stressConfig).toMatchObject({
      model: "currency",
      gainOnFailure: 1,
      startingStress: 0,
      startingMinimum: 0,
      overflow: "cap",
      maxStress: 9,
    });
    expect(createStressTracker()).toEqual({ current: 0, max: 9 });
    expect(ensureStressTracker(character(), BASE_STRESS)).toEqual({ current: 0, max: 9 });
  });

  it("starts a tracker from the world's values", () => {
    expect(createStressTracker(PENALTY)).toEqual({ current: 2, max: 20, minimum: 2 });
    expect(ensureStressTracker(character(), PENALTY)).toEqual({ current: 2, max: 20, minimum: 2 });
  });

  it("starts stress no lower than the minimum, and neither past the max", () => {
    expect(createStressTracker({ startingMinimum: 2 })).toEqual({ current: 2, max: 9, minimum: 2 });
    expect(createStressTracker({ startingStress: 30, startingMinimum: 12, maxStress: 10 })).toEqual(
      {
        current: 10,
        max: 10,
        minimum: 10,
      }
    );
  });
});

describe("changeStress", () => {
  const tracker = (current: number): StressTracker => ({ current, max: 20, minimum: 2 });

  it("adds stress up to the max and reports what went past it", () => {
    expect(changeStress(tracker(5), 1)).toEqual({ previous: 5, current: 6, overflow: 0 });
    expect(changeStress(tracker(19), 4)).toEqual({ previous: 19, current: 20, overflow: 3 });
  });

  it("relieves stress no lower than the minimum", () => {
    expect(changeStress(tracker(5), -10)).toEqual({ previous: 5, current: 2, overflow: 0 });
    expect(changeStress({ current: 3, max: 9 }, -10).current).toBe(0);
  });
});

describe("changeStressMinimum", () => {
  it("raises stress that falls below the new minimum", () => {
    expect(changeStressMinimum({ current: 2, max: 20, minimum: 2 }, 1)).toEqual({
      previousMinimum: 2,
      minimum: 3,
      current: 3,
    });
    expect(changeStressMinimum({ current: 8, max: 20, minimum: 2 }, 1).current).toBe(8);
  });

  it("keeps the minimum between 0 and the max", () => {
    expect(changeStressMinimum({ current: 2, max: 20, minimum: 2 }, -5).minimum).toBe(0);
    expect(changeStressMinimum({ current: 2, max: 20 }, 50)).toMatchObject({
      minimum: 20,
      current: 20,
    });
  });
});

describe("recoverStress with a minimum", () => {
  it("brings stress down to the minimum on a full rest", () => {
    const result = recoverStress({
      character: character({ current: 9, max: 20, minimum: 3 }),
      restType: "long",
      config: PENALTY,
    });
    expect(result).toEqual({ recovered: 6, newStress: 3 });
  });

  it("stops a short rest at the minimum", () => {
    const result = recoverStress({
      character: character({ current: 4, max: 20, minimum: 3 }),
      restType: "short",
      config: PENALTY,
    });
    expect(result).toEqual({ recovered: 1, newStress: 3 });
  });

  it("recovers nothing at or below the minimum", () => {
    const result = recoverStress({
      character: character({ current: 2, max: 20, minimum: 3 }),
      restType: "long",
      config: PENALTY,
    });
    expect(result).toEqual({ recovered: 0, newStress: 2 });
  });
});

describe("stress in custom-test formulas", () => {
  it("gives {STRESS} and {STRESS_MIN}, from the world's start without a tracker", () => {
    expect(stressFormulaValues(character({ current: 7, max: 20, minimum: 3 }))).toEqual({
      STRESS: 7,
      STRESS_MIN: 3,
    });
    expect(stressFormulaValues(character(), PENALTY)).toEqual({ STRESS: 2, STRESS_MIN: 2 });
  });

  it("sets a d20 test's target from the roller's stress", () => {
    // Beat your stress on a d20: the target is stress + 1
    const test: CustomTestDefinition = {
      id: "nerve",
      name: "Nerve",
      description: "",
      triggers: ["manual"],
      roll: { dice: "d20", difficultyFormula: "{STRESS} + 1" },
      outcomes: {},
    };
    const result = resolveCustomTest({
      test,
      abilities: { ...stressFormulaValues(character({ current: 12, max: 20 })), WIT: 0 },
      rng: createRNG(1),
      ctx: createRulesContext(),
    });
    expect(result.target).toBe(13);
    expect(result.success).toBe(result.roll.total >= 13);
  });
});
