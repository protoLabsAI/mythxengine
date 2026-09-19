/**
 * Custom ability sets (#780): a world's rules decide which abilities exist,
 * and the engine resolves tests, attacks, defense and initiative against
 * them instead of STR/AGI/WIT/CON.
 */

import { describe, it, expect } from "vitest";
import { resolveRules, validateRulesConfig, type Character, type Enemy } from "@mythxengine/types";
import { resolveTest } from "../resolution/test.js";
import { resolveAttack } from "../resolution/combat.js";
import { rollInitiative } from "../resolution/initiative.js";
import {
  createRulesContext,
  getDefaultRulesContext,
  calculateDefenseTarget,
  getInitiativeAbility,
  checkAbilityScores,
  normalizeAbilityScores,
  requireKnownAbility,
} from "../rules/context.js";
import { createRNG } from "../rng/index.js";
import { D100_HORROR_RULES, d100HorrorScores } from "./fixtures/d100-horror-rules.js";

function character(
  abilities: Record<string, number>,
  overrides: Partial<Character> = {}
): Character {
  return {
    id: "pc",
    name: "Vasquez",
    abilities,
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
    ...overrides,
  };
}

function enemy(abilities: Record<string, number>): Enemy {
  return {
    id: "thing",
    name: "The Thing",
    description: "",
    abilities,
    hp: { current: 20, max: 20 },
    conditions: [],
    attacks: [],
    armor: 0,
    threat: "standard",
  };
}

const horror = () => createRulesContext(D100_HORROR_RULES);

describe("resolveRules with a replaced ability set", () => {
  it("derives the ability roles from the world's usage flags", () => {
    const rules = resolveRules(D100_HORROR_RULES);
    expect(rules.abilities.map((a) => a.id)).toEqual([
      "STR",
      "SPD",
      "INT",
      "CMB",
      "SAN",
      "FEAR",
      "BODY",
    ]);
    expect(rules.defaultTestAbility).toBe("INT");
    expect(rules.mechanics.defense.ability).toBeUndefined(); // no ability flagged for defense
    expect(rules.mechanics.equipmentParsing.defaultMeleeAbility).toBe("STR");
    expect(rules.mechanics.equipmentParsing.defaultRangedAbility).toBe("CMB");
    expect(rules.mechanics.equipmentParsing.abilityKeywords).toMatchObject({
      speed: "SPD",
      spd: "SPD",
      sanity: "SAN",
      strength: "STR",
    });
    // The default set's keywords that point at abilities this world lacks are gone
    expect(rules.mechanics.equipmentParsing.abilityKeywords.agility).toBeUndefined();
  });

  it("falls back to the first stat when nothing is flagged as the default test", () => {
    const rules = resolveRules({
      abilities: {
        replace: [
          {
            id: "NERVE",
            name: "Nerve",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
            category: "save",
          },
          {
            id: "GRIT",
            name: "Grit",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
        ],
      },
    });
    expect(rules.defaultTestAbility).toBe("GRIT");
  });

  it("keeps an explicit mechanics setting over the derived one", () => {
    const rules = resolveRules({
      ...D100_HORROR_RULES,
      mechanics: { defense: { base: 0, ability: "SPD" } },
    });
    expect(rules.mechanics.defense.ability).toBe("SPD");
  });

  it("merges an override's usage, keeping the ability's other roles", () => {
    const rules = resolveRules({ abilities: { override: { STR: { usage: { damage: true } } } } });
    expect(rules.abilityMap.get("STR")?.usage).toEqual({ meleeAttack: true, damage: true });
    expect(rules.mechanics.equipmentParsing.defaultMeleeAbility).toBe("STR");
  });

  it("doesn't let an ability's name override a ranged keyword", () => {
    const rules = resolveRules({
      abilities: {
        replace: [
          {
            id: "RNG",
            name: "Ranged",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
          {
            id: "GRIT",
            name: "Grit",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
        ],
      },
    });
    expect(rules.mechanics.equipmentParsing.abilityKeywords.ranged).toBeUndefined();
    expect(rules.mechanics.equipmentParsing.abilityKeywords.rng).toBe("RNG");
  });

  it("leaves the default world's choices unchanged", () => {
    const rules = resolveRules(undefined);
    expect(rules.defaultTestAbility).toBe("WIT");
    expect(rules.mechanics.defense.ability).toBe("AGI");
    expect(rules.mechanics.equipmentParsing.defaultMeleeAbility).toBe("STR");
    expect(rules.mechanics.equipmentParsing.defaultRangedAbility).toBe("AGI");
    expect(rules.mechanics.equipmentParsing.abilityKeywords).toMatchObject({
      str: "STR",
      dex: "AGI",
      dexterity: "AGI",
    });
    expect(rules.abilities.every((a) => a.minValue === -5 && a.maxValue === 5)).toBe(true);
  });
});

describe("validateRulesConfig ability references", () => {
  it("rejects references to abilities the world doesn't have", () => {
    const errors = validateRulesConfig({
      ...D100_HORROR_RULES,
      mechanics: {
        defense: { base: 10, ability: "AGI" },
        equipmentParsing: { defaultMeleeAbility: "WIT", abilityKeywords: { dex: "AGI" } },
      },
      customTests: {
        tests: [
          {
            id: "nerve",
            name: "Nerve",
            description: "",
            triggers: ["manual"],
            thresholdTrigger: { ability: "STRESS", threshold: 10, direction: "above" },
            roll: { dice: "d100", underAbility: "SANITY" },
            outcomes: { success: { description: "Holds" }, failure: { description: "Breaks" } },
          },
        ],
      },
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        "mechanics.defense.ability refers to unknown ability AGI",
        "mechanics.equipmentParsing.defaultMeleeAbility refers to unknown ability WIT",
        "mechanics.equipmentParsing.abilityKeywords.dex refers to unknown ability AGI",
        "Custom test nerve: roll.underAbility refers to unknown ability SANITY",
        "Custom test nerve: thresholdTrigger.ability refers to unknown ability STRESS",
      ])
    );
  });

  it("rejects an override of an ability that isn't in the default set", () => {
    expect(validateRulesConfig({ abilities: { override: { SAN: { maxValue: 99 } } } })).toContain(
      "Cannot override ability SAN: not a base ability"
    );
  });

  it("accepts the d100 horror rules", () => {
    expect(validateRulesConfig(D100_HORROR_RULES)).toEqual([]);
  });

  it("rejects ids that differ only by case, since tools match ids in any case", () => {
    const san = (id: string) => ({
      id,
      name: id,
      description: "",
      minValue: 0,
      maxValue: 100,
      defaultValue: 30,
    });
    expect(validateRulesConfig({ abilities: { replace: [san("SAN"), san("san")] } })).toContain(
      "Ability IDs SAN and san differ only by case"
    );
    expect(validateRulesConfig({ abilities: { add: [san("str")] } })).toContain(
      "Ability IDs STR and str differ only by case"
    );
  });
});

describe("ability ids in any case", () => {
  it("resolve to the world's id wherever one is named", () => {
    expect(requireKnownAbility(horror(), "san")).toBe("SAN");
    const result = resolveTest({
      character: character(d100HorrorScores()),
      ability: "san",
      difficulty: 12,
      rng: createRNG(1),
      rules: horror(),
    });
    expect(result.ability).toBe("SAN");
    expect(result.abilityMod).toBe(25);
  });

  it("rekey a score sheet, keeping a score given under the world's own id", () => {
    expect(normalizeAbilityScores(horror(), { str: 35, Spd: 40, AGI: 3 })).toEqual({
      STR: 35,
      SPD: 40,
      AGI: 3,
    });
    // Both orders keep STR 2 and leave str for the check to report
    for (const scores of [
      { str: 1, STR: 2 },
      { STR: 2, str: 1 },
    ]) {
      const normalized = normalizeAbilityScores(horror(), scores);
      expect(normalized).toEqual({ STR: 2, str: 1 });
      expect(checkAbilityScores(horror(), normalized)).toContain(
        "unknown ability str (this world's id is STR)"
      );
    }
  });
});

describe("resolveTest against a custom ability set", () => {
  it("rolls a named custom ability", () => {
    const result = resolveTest({
      character: character(d100HorrorScores()),
      ability: "SAN",
      difficulty: 12,
      rng: createRNG(1),
      rules: horror(),
    });
    expect(result.ability).toBe("SAN");
    expect(result.abilityMod).toBe(25);
  });

  it("uses the world's default test ability when none is named", () => {
    const result = resolveTest({
      character: character(d100HorrorScores()),
      difficulty: 12,
      rng: createRNG(1),
      rules: horror(),
    });
    expect(result.ability).toBe("INT");
  });

  it("uses the world's default test ability for a skill the character lacks", () => {
    const result = resolveTest({
      character: character(d100HorrorScores()),
      skill: "Xenobiology",
      difficulty: 12,
      rng: createRNG(1),
      rules: horror(),
    });
    expect(result.ability).toBe("INT");
  });

  it("throws for an ability the world doesn't define, naming the valid ones", () => {
    expect(() =>
      resolveTest({
        character: character(d100HorrorScores()),
        ability: "WIT",
        difficulty: 12,
        rng: createRNG(1),
        rules: horror(),
      })
    ).toThrow(
      /Unknown ability "WIT"\. This world's abilities are: STR, SPD, INT, CMB, SAN, FEAR, BODY\./
    );
  });

  it("throws when the character has no score for a valid ability", () => {
    const { BODY: _missing, ...rest } = d100HorrorScores();
    expect(() =>
      resolveTest({
        character: character(rest),
        ability: "BODY",
        difficulty: 12,
        rng: createRNG(1),
        rules: horror(),
      })
    ).toThrow(/Vasquez has no BODY score/);
  });

  it("still defaults to WIT in the default world", () => {
    const result = resolveTest({
      character: character({ STR: 1, AGI: 2, WIT: 3, CON: 0 }),
      difficulty: 12,
      rng: createRNG(1),
      rules: getDefaultRulesContext(),
    });
    expect(result.ability).toBe("WIT");
    expect(result.abilityMod).toBe(3);
  });
});

describe("combat against a custom ability set", () => {
  it("attacks with a custom ability", () => {
    const result = resolveAttack({
      attacker: character(d100HorrorScores({ CMB: 50 })),
      defender: enemy(d100HorrorScores()),
      weapon: { name: "Pistol", damage: "d10", ability: "CMB" },
      rng: createRNG(3),
      rules: horror(),
    });
    expect(result.roll.total - result.roll.natural).toBe(50);
  });

  it("throws for a weapon ability the world doesn't define", () => {
    expect(() =>
      resolveAttack({
        attacker: character(d100HorrorScores()),
        defender: enemy(d100HorrorScores()),
        weapon: { name: "Pistol", damage: "d10", ability: "AGI" },
        rng: createRNG(3),
        rules: horror(),
      })
    ).toThrow(/Unknown ability "AGI"/);
  });

  it("defends with the base value alone when no ability is flagged for defense", () => {
    expect(calculateDefenseTarget(horror(), d100HorrorScores())).toBe(10);
  });

  it("rolls initiative on the flagged ability, or the die alone when none is", () => {
    expect(getInitiativeAbility(horror())).toBe("SPD");
    const noInitiative = createRulesContext({
      abilities: {
        replace: [
          {
            id: "GRIT",
            name: "Grit",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
        ],
      },
    });
    expect(getInitiativeAbility(noInitiative)).toBeUndefined();
    const order = rollInitiative(
      [character({ GRIT: 90 }, { id: "a" }), character({ GRIT: 10 }, { id: "b" })],
      createRNG(9),
      noInitiative
    );
    expect(order).toHaveLength(2);
  });
});
