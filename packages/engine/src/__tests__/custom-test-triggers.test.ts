/**
 * Custom tests (#785): an outcome table can reuse the check's own roll,
 * roll-under tests apply modifiers to the target, and formulas read the
 * roller's trackers. Placeholder content only.
 */

import { describe, it, expect } from "vitest";
import { validateRulesConfig, type Character, type CustomTestDefinition } from "@mythxengine/types";
import { resolveCustomTest } from "../rules/custom-test.js";
import { createRulesContext } from "../rules/context.js";
import { trackerFormulaValues } from "../resolution/stress.js";
import { createRNG } from "../rng/index.js";

const rows = [
  { range: [1, 10] as [number, number], description: "Low" },
  { range: [11, 20] as [number, number], description: "High" },
];

const nerve = (table: CustomTestDefinition["outcomes"]["failure"]): CustomTestDefinition => ({
  id: "nerve",
  name: "Nerve",
  description: "",
  triggers: ["critical_failure"],
  // Can't succeed: every roll lands on the failure table
  roll: { dice: "d20", difficulty: 99 },
  outcomes: { success: { description: "Fine" }, failure: table },
});

function resolve(test: CustomTestDefinition, seed = 5, abilities: Record<string, number> = {}) {
  const rng = createRNG(seed);
  const result = resolveCustomTest({ test, abilities, rng, ctx: createRulesContext() });
  return { result, cursor: rng.getState().cursor };
}

describe("an outcome table that reuses the check's roll", () => {
  it("picks the row with the check's natural roll, without rolling again", () => {
    const { result, cursor } = resolve(
      nerve({ description: "Panics", table: { useCheckRoll: true, entries: rows } })
    );
    expect(result.tableRoll?.roll).toBe(result.roll.natural);
    expect(result.tableRoll?.dice).toBe("d20");
    expect(result.tableRoll?.entry.description).toBe(result.roll.natural <= 10 ? "Low" : "High");
    // One die: the check's
    expect(cursor).toBe(1);
  });

  it("still rolls its own dice without useCheckRoll", () => {
    const { result, cursor } = resolve(
      nerve({ description: "Panics", table: { dice: "d20", entries: rows } })
    );
    expect(cursor).toBe(2);
    expect(result.tableRoll?.dice).toBe("d20");
  });

  it("is required to have dice or useCheckRoll", () => {
    expect(
      validateRulesConfig({
        customTests: {
          tests: [nerve({ description: "Panics", table: { entries: rows } })],
        },
      })
    ).toContain(
      "Custom test nerve: the failure table needs dice, or useCheckRoll to reuse the check's roll"
    );
  });
});

describe("roll-under custom tests", () => {
  const save: CustomTestDefinition = {
    id: "save",
    name: "Save",
    description: "",
    triggers: ["manual"],
    roll: { dice: "d100", underAbility: "SAN" },
    outcomes: { success: { description: "Saved" }, failure: { description: "Failed" } },
  };

  it("apply modifiers to the target and compare the die itself", () => {
    const rng = createRNG(7);
    const result = resolveCustomTest({
      test: save,
      abilities: { SAN: 40 },
      rng,
      ctx: createRulesContext(),
      modifiers: -10,
    });
    expect(result.target).toBe(30);
    expect(result.roll.total).toBe(result.roll.natural);
    expect(result.success).toBe(result.roll.natural <= 30);
  });
});

describe("tracker values in formulas", () => {
  it("adds {HEALTH} and {HEALTH_MAX} to the stress values", () => {
    const character = {
      hp: { current: 4, max: 10 },
      stress: { current: 7, max: 20, minimum: 3 },
    } as unknown as Character;
    expect(trackerFormulaValues(character)).toMatchObject({
      STRESS: 7,
      STRESS_MIN: 3,
      HEALTH: 4,
      HEALTH_MAX: 10,
    });
  });

  it("adds {WOUNDS} and {WOUNDS_MAX} from the wound track", () => {
    const character = {
      hp: { current: 4, max: 10 },
      wounds: { current: 2, max: 3 },
    } as unknown as Character;
    expect(trackerFormulaValues(character, undefined, { maxWounds: 5 })).toMatchObject({
      WOUNDS: 2,
      WOUNDS_MAX: 3,
    });
  });

  it("reads the world's max Wounds before a character has taken any", () => {
    const character = { hp: { current: 10, max: 10 } } as unknown as Character;
    expect(trackerFormulaValues(character, undefined, { maxWounds: 5 })).toMatchObject({
      WOUNDS: 0,
      WOUNDS_MAX: 5,
    });
    // Nothing is written: the values are read-only
    expect(character.wounds).toBeUndefined();
  });
});
