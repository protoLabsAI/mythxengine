/**
 * Critical rules for percentile systems (#782): doubles are criticals
 * whose kind follows the check, some naturals always fail, and 00 / 99
 * are unconditional criticals on a zero-based d100.
 */

import { describe, it, expect } from "vitest";
import {
  BASE_CRITICALS,
  DEFAULT_OUTCOME_THRESHOLDS,
  validateRulesConfig,
  type Character,
  type CriticalsConfig,
  type Enemy,
} from "@mythxengine/types";
import {
  determineOutcomeFromConfig,
  isDoubles,
  unconditionalCriticals,
} from "../resolution/outcome.js";
import { resolveTest } from "../resolution/test.js";
import { resolveAttack } from "../resolution/combat.js";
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

  it("counts a partial as a failure for a double (a roll-under near miss)", () => {
    const withPartial = { criticalSuccess: 1000, success: 0, partial: -5 };
    // 55 against 52: margin -3 is a partial, and the check failed
    expect(determineOutcomeFromConfig(52 - 55, 55, withPartial, PERCENTILE)).toBe(
      "critical_failure"
    );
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

  it("floors an always-succeed band at success without capping a margin critical", () => {
    const floor = { ...BASE_CRITICALS, alwaysSucceed: [[1, 5]] as [number, number][] };
    const withCrits = { criticalSuccess: 10, success: 1, partial: 1 };
    expect(determineOutcomeFromConfig(20, 3, withCrits, floor)).toBe("critical_success");
    expect(determineOutcomeFromConfig(-50, 3, withCrits, floor)).toBe("success");
  });

  it("rejects inverted and overlapping bands", () => {
    const errors = validateRulesConfig({
      mechanics: {
        criticals: {
          alwaysFail: [
            [90, 99],
            [9, 5],
          ],
          alwaysSucceed: [[95, 97]],
        },
      },
    });
    expect(errors).toContain("criticals.alwaysFail range [9, 5] is inverted");
    expect(errors).toContain("criticals.alwaysFail and alwaysSucceed ranges overlap");
  });

  it("rejects contradictions, bands off the die, and doubles without a d100", () => {
    const d100 = { enabled: true, dice: "d100", zeroBased: true };
    expect(
      validateRulesConfig({
        mechanics: {
          rollUnder: d100,
          criticals: { successOn: [95], failureOn: [99], alwaysFail: [[90, 99]] },
        },
      })
    ).toContain(
      "criticals: 95 can't be a critical of one kind inside a band that forces the other"
    );
    expect(
      validateRulesConfig({
        mechanics: { rollUnder: d100, criticals: { alwaysFail: [[100, 110]] } },
      })
    ).toContain("criticals.alwaysFail range [100, 110] misses the test die (0–99)");
    expect(validateRulesConfig({ mechanics: { criticals: { doubles: true } } })).toContain(
      "criticals.doubles needs a d100 test die (mechanics.rollUnder.dice)"
    );
    // The documented config is clean
    expect(validateRulesConfig({ mechanics: { rollUnder: d100, criticals: PERCENTILE } })).toEqual(
      []
    );
  });

  it("rejects a roll-under test die with a modifier or a pool (#801)", () => {
    for (const dice of ["d100-1", "d20+1", "2d10"]) {
      expect(validateRulesConfig({ mechanics: { rollUnder: { enabled: true, dice } } })).toContain(
        `mechanics.rollUnder.dice "${dice}" must be a single die with no modifier, like "d100"`
      );
    }
    expect(
      validateRulesConfig({ mechanics: { rollUnder: { enabled: true, dice: "1d100" } } })
    ).toEqual([]);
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

describe("attacks keep only the unconditional criticals", () => {
  it("doesn't make a d20 11 a critical in a world with doubles", () => {
    // A d100 test die with doubles; attacks still roll a d20
    const rules = createRulesContext({
      mechanics: {
        rollUnder: { enabled: true, dice: "d100", zeroBased: true },
        criticals: { doubles: true },
      },
    });
    const fighter = (id: string): Enemy => ({
      id,
      name: id,
      description: "",
      abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
      hp: { current: 50, max: 50 },
      conditions: [],
      attacks: [],
      armor: 0,
      threat: "standard",
    });
    for (let seed = 1; seed <= 400; seed++) {
      const result = resolveAttack({
        attacker: fighter("a"),
        defender: fighter("b"),
        weapon: { name: "Club", damage: "d6", ability: "STR" },
        rng: createRNG(seed),
        rules,
      });
      if (result.roll.natural !== 11) continue;
      expect(result.critical).toBeUndefined();
      expect(result.outcome).not.toMatch(/^critical_/);
      return;
    }
    throw new Error("no natural 11 in range");
  });
});
