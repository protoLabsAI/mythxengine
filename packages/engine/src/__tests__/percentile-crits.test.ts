/**
 * Critical rules for percentile systems (#782): doubles are criticals
 * whose kind follows the check, some naturals always fail, and 00 / 99
 * are unconditional criticals on a zero-based d100.
 */

import { describe, it, expect } from "vitest";
import {
  BASE_CRITICALS,
  DEFAULT_OUTCOME_THRESHOLDS,
  type Character,
  type CriticalsConfig,
} from "@mythxengine/types";
import {
  determineOutcomeFromConfig,
  isDoubles,
  unconditionalCriticals,
} from "../resolution/outcome.js";
import { resolveTest } from "../resolution/test.js";
import { createRulesContext } from "../rules/context.js";
import { createRNG } from "../rng/index.js";

/** A zero-based d100: 00 and 99 always count, doubles follow the check, 90–99 fail */
const PERCENTILE: CriticalsConfig = {
  ...BASE_CRITICALS,
  successOn: [0],
  failureOn: [99],
  doubles: true,
  alwaysFail: [[90, 99]],
};

// No partial band: a margin of 1 or more succeeds (die under the target)
const THRESHOLDS = { criticalSuccess: 1000, success: 1, partial: 1 };
const outcome = (natural: number, margin: number, criticals = PERCENTILE) =>
  determineOutcomeFromConfig(margin, natural, THRESHOLDS, criticals);

describe("percentile criticals", () => {
  it("makes 00 a critical success and 99 a critical failure, whatever the margin", () => {
    expect(outcome(0, -40)).toBe("critical_success");
    expect(outcome(99, 40)).toBe("critical_failure");
  });

  it("makes doubles a critical of the check's kind", () => {
    // 55 under a target of 60 passes; under 50 it fails
    expect(outcome(55, 60 - 55)).toBe("critical_success");
    expect(outcome(55, 50 - 55)).toBe("critical_failure");
    expect(outcome(11, 30 - 11)).toBe("critical_success");
  });

  it("fails 90–99 however good the target, without making them criticals", () => {
    expect(outcome(95, 100 - 95)).toBe("failure");
    expect(outcome(90, 100 - 90)).toBe("failure");
    // 89 is an ordinary roll
    expect(outcome(89, 100 - 89)).toBe("success");
  });

  it("leaves other naturals to the margin", () => {
    expect(outcome(42, 50 - 42)).toBe("success");
    expect(outcome(42, 40 - 42)).toBe("failure");
  });

  it("can force a success band too, and list conditional criticals by hand", () => {
    const custom = {
      ...BASE_CRITICALS,
      alwaysSucceed: [[1, 5]] as [number, number][],
      conditionalOn: [7],
    };
    expect(outcome(3, -50, custom)).toBe("success");
    expect(outcome(7, 5, custom)).toBe("critical_success");
    expect(outcome(7, -5, custom)).toBe("critical_failure");
  });

  it("finds doubles by the last two digits", () => {
    expect([0, 11, 55, 99, 100].map(isDoubles)).toEqual([true, true, true, true, true]);
    expect([1, 10, 12, 98, 101].map(isDoubles)).toEqual([false, false, false, false, false]);
  });

  it("keeps only the unconditional criticals for another die", () => {
    expect(unconditionalCriticals(PERCENTILE)).toEqual({
      ...BASE_CRITICALS,
      successOn: [0],
      failureOn: [99],
    });
  });
});

describe("the default d20 world", () => {
  it("is unchanged: 20 and 1 are criticals, 11 is not", () => {
    const d20 = (natural: number, margin: number) =>
      determineOutcomeFromConfig(margin, natural, DEFAULT_OUTCOME_THRESHOLDS, BASE_CRITICALS);
    expect(d20(20, -10)).toBe("critical_success");
    expect(d20(1, 10)).toBe("critical_failure");
    expect(d20(11, 0)).toBe(
      determineOutcomeFromConfig(0, 12, DEFAULT_OUTCOME_THRESHOLDS, BASE_CRITICALS)
    );
  });
});

describe("resolveTest on a zero-based d100", () => {
  const rules = createRulesContext({
    mechanics: {
      rollUnder: { enabled: true, dice: "d100", zeroBased: true },
      criticals: PERCENTILE,
      outcomeThresholds: THRESHOLDS,
    },
  });
  const character = {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 50, AGI: 0, WIT: 0, CON: 0 },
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
  } as Character;

  it("marks doubles critical, of the kind each roll against STR 50 earned", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 2000 && kinds.size < 2; seed++) {
      const result = resolveTest({
        character,
        ability: "STR",
        difficulty: 0,
        rng: createRNG(seed),
        rules,
      });
      const natural = result.roll.natural;
      if (!isDoubles(natural) || natural === 0 || natural === 99) continue;
      expect(result.critical).toBe(true);
      expect(result.outcome).toBe(natural < 50 ? "critical_success" : "critical_failure");
      kinds.add(result.outcome);
    }
    // Both a passing and a failing doubles roll came up
    expect([...kinds].sort()).toEqual(["critical_failure", "critical_success"]);
  });
});
