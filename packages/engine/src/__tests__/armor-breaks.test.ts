/**
 * Armor that breaks (#787): in a world with `damage.armorBreaks`, armor is
 * a threshold rather than a subtraction. Damage reduction comes off every
 * hit first, and anti-armor weapons ignore and destroy armor.
 */

import { describe, it, expect } from "vitest";
import type { Character, Enemy, Weapon } from "@mythxengine/types";
import { calculateDamage } from "../resolution/damage.js";
import { resolveAttack } from "../resolution/combat.js";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "../rules/context.js";
import { createRNG } from "../rng/index.js";

const breaking = () => createRulesContext({ mechanics: { damage: { armorBreaks: true } } });

/** A weapon that always deals exactly `n` damage (d1 + n-1). */
const fixed = (n: number, properties?: string[]): Weapon => ({
  name: "Test",
  damage: `d1+${n - 1}`,
  ability: "STR",
  properties,
});

function hit(
  damage: number,
  armor: number,
  rules: RulesContext,
  options: { damageReduction?: number; antiArmor?: boolean } = {}
) {
  return calculateDamage(fixed(damage), 0, armor, createRNG(1), rules, options);
}

describe("calculateDamage with breaking armor", () => {
  it("ignores a hit below the armor, leaving it intact", () => {
    expect(hit(6, 7, breaking())).toMatchObject({ damage: 0, armorDestroyed: false });
  });

  it("destroys the armor on a hit at or above it, and the rest goes through", () => {
    expect(hit(6, 6, breaking())).toMatchObject({ damage: 0, armorDestroyed: true });
    expect(hit(6, 4, breaking())).toMatchObject({ damage: 2, armorDestroyed: true });
  });

  it("has nothing to break without armor", () => {
    expect(hit(6, 0, breaking())).toMatchObject({ damage: 6, armorDestroyed: false });
  });

  it("doesn't take the below-armor branch when there is no armor", () => {
    // A negative modifier can take a roll below zero; with no armor that's
    // a small hit, and minimumDamage still applies (#824)
    const floored = createRulesContext({
      mechanics: { damage: { armorBreaks: true, minimumDamage: 1 } },
    });
    expect(calculateDamage(fixed(1), -5, 0, createRNG(1), floored)).toMatchObject({
      damage: 1,
      armorDestroyed: false,
    });
  });

  it("lets an anti-armor weapon ignore and destroy armor", () => {
    expect(hit(6, 10, breaking(), { antiArmor: true })).toMatchObject({
      damage: 6,
      armorDestroyed: true,
    });
    expect(hit(6, 0, breaking(), { antiArmor: true })).toMatchObject({
      damage: 6,
      armorDestroyed: false,
    });
  });

  it("takes damage reduction off first, even through anti-armor", () => {
    // 6 - 2 = 4 is below armor 5
    expect(hit(6, 5, breaking(), { damageReduction: 2 })).toMatchObject({
      damage: 0,
      damageReduction: 2,
      armorDestroyed: false,
    });
    expect(hit(6, 5, breaking(), { damageReduction: 2, antiArmor: true })).toMatchObject({
      damage: 4,
      armorDestroyed: true,
    });
  });

  it("never lets damage reduction take a hit below zero", () => {
    expect(hit(3, 0, breaking(), { damageReduction: 5 })).toMatchObject({
      damage: 0,
      damageReduction: 3,
    });
  });

  it("treats a non-finite damage reduction as none", () => {
    expect(hit(6, 0, breaking(), { damageReduction: Number.NaN })).toMatchObject({
      damage: 6,
      damageReduction: 0,
    });
  });

  it("applies minimumDamage to any hit armor doesn't stop", () => {
    const rules = createRulesContext({
      mechanics: { damage: { armorBreaks: true, minimumDamage: 1 } },
    });
    // Ignored below the armor, minimum or not
    expect(hit(3, 5, rules)).toMatchObject({ damage: 0, armorDestroyed: false });
    // Breaking it exactly, or anti-armor soaked by reduction, still deals the minimum
    expect(hit(5, 5, rules)).toMatchObject({ damage: 1, armorDestroyed: true });
    expect(hit(3, 4, rules, { damageReduction: 5, antiArmor: true })).toMatchObject({
      damage: 1,
      armorDestroyed: true,
    });
  });
});

describe("calculateDamage in the default world", () => {
  it("still subtracts armor and never breaks it", () => {
    expect(hit(6, 4, getDefaultRulesContext())).toMatchObject({
      damage: 2,
      armorReduction: 4,
      armorDestroyed: false,
    });
    expect(hit(6, 10, getDefaultRulesContext(), { antiArmor: true })).toMatchObject({
      damage: 0,
      armorDestroyed: false,
    });
  });

  it("takes damage reduction off before armor", () => {
    expect(hit(6, 4, getDefaultRulesContext(), { damageReduction: 1 })).toMatchObject({
      damage: 1,
      damageReduction: 1,
    });
  });
});

function attacker(): Character {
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
  };
}

function defender(armor: number, damageReduction?: number): Enemy {
  return {
    id: "thing",
    name: "The Thing",
    description: "",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 500, max: 500 },
    conditions: [],
    attacks: [],
    armor,
    ...(damageReduction === undefined ? {} : { damageReduction }),
    threat: "standard",
  };
}

function attack(
  seed: number,
  weapon: Weapon,
  armor: number,
  rules = breaking(),
  damageReduction?: number
) {
  return resolveAttack({
    attacker: attacker(),
    defender: defender(armor, damageReduction),
    weapon,
    rng: createRNG(seed),
    rules,
  });
}

/** First seed whose attack has the given outcome. */
function seedFor(
  outcome: "success" | "partial" | "failure" | "critical_success",
  weapon: Weapon
): number {
  const seed = [...Array(500).keys()]
    .map((s) => s + 1)
    .find((s) => attack(s, weapon, 1).outcome === outcome);
  if (seed === undefined) throw new Error(`no ${outcome} seed in range`);
  return seed;
}

describe("resolveAttack with breaking armor", () => {
  it("reports broken armor on a full hit", () => {
    const weapon = fixed(20);
    const result = attack(seedFor("success", weapon), weapon, 3);
    expect(result.armorDestroyed).toBe(true);
    expect(result.damage).toBe(17);
  });

  it("doesn't break armor on a miss", () => {
    const weapon = fixed(20);
    const result = attack(seedFor("failure", weapon), weapon, 3);
    expect(result.outcome).toBe("failure");
    expect(result.armorDestroyed).toBeUndefined();
  });

  it("measures a graze against the armor like any other hit (#824)", () => {
    // A graze of 20 × 0.5 = 10 is well past armor 3, so it breaks it and
    // 7 gets through. Before #824 the graze was taken from the already
    // post-armor damage and never broke anything, so a run of grazes
    // chipped a character down through armor that stayed intact.
    const weapon = fixed(20);
    const big = attack(seedFor("partial", weapon), weapon, 3);
    expect(big.outcome).toBe("partial");
    expect(big.armorDestroyed).toBe(true);
    expect(big.grazeDamage).toBe(7);
  });

  it("keeps the critical multiplier on a graze", () => {
    // `criticalHit` reads the natural roll, not the outcome band, so a
    // world with a wide critical range can crit on a partial. The graze
    // has to carry the multiplier the hit path applies (#824).
    const weapon = fixed(6);
    const crits = createRulesContext({
      mechanics: {
        damage: { armorBreaks: true },
        criticals: { successOn: [...Array(20).keys()].map((n) => n + 1), autoSuccess: false },
      },
    });
    const plain = createRulesContext({ mechanics: { damage: { armorBreaks: true } } });
    const seed = [...Array(500).keys()]
      .map((n) => n + 1)
      .find((n) => attack(n, weapon, 2, crits).outcome === "partial");
    if (seed === undefined) throw new Error("no partial seed in range");

    // 6 × 0.5 = 3, doubled by the crit = 6, less armor 2
    expect(attack(seed, weapon, 2, crits).grazeDamage).toBe(4);
    // The same roll without the critical: 3 − 2
    expect(attack(seed, weapon, 2, plain).grazeDamage).toBe(1);
  });

  it("lets an anti-armor graze through, and breaks the armor anyway", () => {
    // The weapon is defined by getting through: a graze of 3 against armor
    // 5 would otherwise be stopped by armor the weapon ignores
    const weapon = fixed(6, ["AA"]);
    const result = attack(seedFor("partial", weapon), weapon, 5);
    expect(result.outcome).toBe("partial");
    expect(result.grazeDamage).toBe(3);
    expect(result.armorDestroyed).toBe(true);
  });

  it("a graze under the armor does nothing and leaves it intact", () => {
    // 6 × 0.5 = 3, under armor 5
    const weapon = fixed(6);
    const small = attack(seedFor("partial", weapon), weapon, 5);
    expect(small.outcome).toBe("partial");
    expect(small.grazeDamage).toBe(0);
    expect(small.armorDestroyed).toBeUndefined();
  });

  it("takes the defender's damage reduction off first", () => {
    const weapon = fixed(20);
    const seed = seedFor("success", weapon);
    expect(attack(seed, weapon, 3, breaking(), 2).damage).toBe(15);
    expect(attack(seed, weapon, 3, getDefaultRulesContext(), 2).damage).toBe(15);
  });

  it("multiplies a crit after the armor step, so armor still stops it", () => {
    const weapon = fixed(4);
    const result = attack(seedFor("critical_success", weapon), weapon, 5);
    expect(result.outcome).toBe("critical_success");
    expect(result.damage).toBe(0);
    expect(result.armorDestroyed).toBeUndefined();
  });

  it("knows an anti-armor weapon by its AA or anti-armor property", () => {
    for (const property of ["AA", "anti-armor", "Anti Armor", "[AA]", "anti-armour"]) {
      const weapon = fixed(4, [property]);
      const result = attack(seedFor("success", weapon), weapon, 10);
      expect(result.armorDestroyed).toBe(true);
      expect(result.damage).toBe(4);
    }
    // Other properties don't count
    const plain = fixed(4, ["two-handed"]);
    const blocked = attack(seedFor("success", plain), plain, 10);
    expect(blocked.armorDestroyed).toBeUndefined();
    expect(blocked.damage).toBe(0);
  });

  it("never reports broken armor in the default world", () => {
    const weapon = fixed(20);
    const result = attack(seedFor("success", weapon), weapon, 3, getDefaultRulesContext());
    expect(result.armorDestroyed).toBeUndefined();
    expect(result.damage).toBe(17);
  });
});
