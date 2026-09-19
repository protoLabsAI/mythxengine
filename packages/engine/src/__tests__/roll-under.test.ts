/**
 * Roll-under test resolution (#781): the target is ability + skill +
 * modifiers and the raw die has to come in under it.
 */

import { describe, it, expect } from "vitest";
import { resolveTest } from "../resolution/test.js";
import { createRulesContext, getDefaultRulesContext } from "../rules/context.js";
import { createRNG } from "../rng/index.js";
import type { Character } from "@mythxengine/types";

function createCharacter(strength: number, skillBonus = 0): Character {
  return {
    id: "roll-under-char",
    name: "Roll-Under Character",
    abilities: { STR: strength, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 10, max: 10 },
    skills: [
      { id: "athletics", name: "Athletics", ability: "STR", bonus: skillBonus, description: "" },
    ],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    archetypeId: "test",
    equipment: { weapons: [], armor: null, gear: [] },
  };
}

// Criticals and the partial tier are switched off so these tests exercise
// only the target/margin math; critical rules for percentile systems are #782.
function rollUnderRules(extra: { zeroBased?: boolean; success?: number } = {}) {
  return createRulesContext({
    mechanics: {
      rollUnder: { enabled: true, dice: "d100", zeroBased: extra.zeroBased },
      criticals: { successOn: [], failureOn: [] },
      outcomeThresholds: {
        criticalSuccess: 1000,
        success: extra.success ?? 0,
        partial: extra.success ?? 0,
      },
    },
  });
}

const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

describe("resolveTest in roll-under mode", () => {
  it("rolls against ability + skill + modifiers and compares the raw die", () => {
    const result = resolveTest({
      character: createCharacter(35, 10),
      skill: "Athletics",
      difficulty: 12,
      modifiers: [{ source: "helped", amount: 5 }],
      rng: createRNG(42),
      rules: rollUnderRules(),
    });

    expect(result.difficulty).toBe(50);
    expect(result.totalMod).toBe(50);
    expect(result.roll.total).toBe(result.roll.natural);
    expect(result.margin).toBe(50 - result.roll.natural);
    expect(result.success).toBe(result.roll.natural <= 50);
  });

  it("never lets a higher skill turn a success into a failure", () => {
    let lowSuccesses = 0;
    let highSuccesses = 0;
    for (const seed of SEEDS) {
      const low = resolveTest({
        character: createCharacter(30, 0),
        skill: "Athletics",
        difficulty: 12,
        rng: createRNG(seed),
        rules: rollUnderRules(),
      });
      const high = resolveTest({
        character: createCharacter(30, 20),
        skill: "Athletics",
        difficulty: 12,
        rng: createRNG(seed),
        rules: rollUnderRules(),
      });
      expect(high.roll.natural).toBe(low.roll.natural);
      if (low.success) expect(high.success).toBe(true);
      if (low.success) lowSuccesses++;
      if (high.success) highSuccesses++;
    }
    expect(highSuccesses).toBeGreaterThan(lowSuccesses);
  });

  it("ignores difficulty", () => {
    const at = (difficulty: number) =>
      resolveTest({
        character: createCharacter(40),
        ability: "STR",
        difficulty,
        rng: createRNG(7),
        rules: rollUnderRules(),
      });
    expect(at(4)).toEqual(at(30));
  });

  it("is die ≤ target by default and die < target with outcomeThresholds.success = 1", () => {
    const natural = resolveTest({
      character: createCharacter(0),
      ability: "STR",
      difficulty: 12,
      rng: createRNG(99),
      rules: rollUnderRules(),
    }).roll.natural;
    const onTarget = (success: number) =>
      resolveTest({
        character: createCharacter(natural),
        ability: "STR",
        difficulty: 12,
        rng: createRNG(99),
        rules: rollUnderRules({ success }),
      });

    expect(onTarget(0).success).toBe(true);
    expect(onTarget(1).success).toBe(false);
  });

  it("reads a 0-based d100 as 00–99 from the same RNG draw", () => {
    const faces = new Set<number>();
    for (const seed of SEEDS) {
      const oneBased = resolveTest({
        character: createCharacter(50),
        ability: "STR",
        difficulty: 12,
        rng: createRNG(seed),
        rules: rollUnderRules(),
      });
      const zeroBased = resolveTest({
        character: createCharacter(50),
        ability: "STR",
        difficulty: 12,
        rng: createRNG(seed),
        rules: rollUnderRules({ zeroBased: true }),
      });
      expect(zeroBased.roll.natural).toBe(oneBased.roll.natural - 1);
      expect(zeroBased.roll.rolls).toEqual(oneBased.roll.rolls.map((face) => face - 1));
      faces.add(zeroBased.roll.natural);
    }
    expect(Math.min(...faces)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...faces)).toBeLessThanOrEqual(99);
  });

  it("shifts both advantage rolls on a 0-based die", () => {
    const d20Rules = (zeroBased: boolean) =>
      createRulesContext({ mechanics: { rollUnder: { enabled: true, dice: "d20", zeroBased } } });
    for (const seed of SEEDS.slice(0, 100)) {
      const at = (zeroBased: boolean) =>
        resolveTest({
          character: createCharacter(10),
          ability: "STR",
          difficulty: 12,
          advantageSources: ["cover"],
          rng: createRNG(seed),
          rules: d20Rules(zeroBased),
        });
      const oneBased = at(false);
      const zeroBased = at(true);
      const [a, b] = oneBased.roll.advantage!.bothRolls;
      expect(zeroBased.roll.advantage?.bothRolls).toEqual([a - 1, b - 1]);
      expect(zeroBased.roll.natural).toBe(oneBased.roll.natural - 1);
      expect(zeroBased.roll.rolls).toEqual([zeroBased.roll.natural]);
    }
  });

  it("lowers the target for a condition penalty", () => {
    const shaken = createCharacter(40);
    shaken.conditions = [
      {
        id: "shaken",
        name: "Shaken",
        description: "",
        duration: "until_rest",
        effects: [{ type: "MODIFY_ABILITY", ability: "STR", amount: -10 }],
        stackable: false,
      },
    ];
    const result = resolveTest({
      character: shaken,
      ability: "STR",
      difficulty: 12,
      rng: createRNG(3),
      rules: rollUnderRules(),
    });
    expect(result.difficulty).toBe(30);
  });
});

describe("resolveTest advantage in roll-under mode", () => {
  const at = (seed: number, sources: { advantage?: string[]; disadvantage?: string[] }) =>
    resolveTest({
      character: createCharacter(40),
      ability: "STR",
      difficulty: 12,
      advantageSources: sources.advantage,
      disadvantageSources: sources.disadvantage,
      rng: createRNG(seed),
      rules: rollUnderRules(),
    });

  it("rolls the d100 twice and keeps the lower die for advantage", () => {
    for (const seed of SEEDS.slice(0, 100)) {
      const result = at(seed, { advantage: ["cover"] });
      const [a, b] = result.roll.advantage!.bothRolls;
      expect(result.roll.natural).toBe(Math.min(a, b));
    }
  });

  it("keeps the higher die for disadvantage", () => {
    for (const seed of SEEDS.slice(0, 100)) {
      const result = at(seed, { disadvantage: ["darkness"] });
      const [a, b] = result.roll.advantage!.bothRolls;
      expect(result.roll.natural).toBe(Math.max(a, b));
    }
  });

  it("succeeds at least as often with advantage and at most as often with disadvantage", () => {
    let normal = 0;
    let advantage = 0;
    let disadvantage = 0;
    for (const seed of SEEDS) {
      if (at(seed, {}).success) normal++;
      if (at(seed, { advantage: ["cover"] }).success) advantage++;
      if (at(seed, { disadvantage: ["darkness"] }).success) disadvantage++;
    }
    expect(advantage).toBeGreaterThan(normal);
    expect(disadvantage).toBeLessThan(normal);
  });
});

describe("rollUnder.zeroBased without roll-under", () => {
  it("changes nothing", () => {
    const run = (zeroBased: boolean) =>
      resolveTest({
        character: createCharacter(2, 3),
        skill: "Athletics",
        difficulty: 12,
        rng: createRNG(11),
        rules: createRulesContext({
          mechanics: { rollUnder: { enabled: false, dice: "d100", zeroBased } },
        }),
      });
    expect(run(true)).toEqual(run(false));
  });
});

describe("resolveTest in roll-over mode (unchanged)", () => {
  it("adds the modifiers to the die and compares against the difficulty", () => {
    const result = resolveTest({
      character: createCharacter(2, 3),
      skill: "Athletics",
      difficulty: 12,
      rng: createRNG(42),
      rules: getDefaultRulesContext(),
    });

    expect(result.difficulty).toBe(12);
    expect(result.roll.total).toBe(result.roll.natural + 5);
    expect(result.margin).toBe(result.roll.total - 12);
  });
});
