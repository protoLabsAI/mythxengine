/**
 * Roll-under combat (#788).
 *
 * Combat used to ignore the ruleset's test die: attacks always rolled a
 * d20 against a defense target, and initiative always rolled a d20. In a
 * d100 roll-under world an attack is an ordinary check of the weapon's
 * ability — same die, same direction, same critical rules — and turn
 * order comes out of a check rather than a separate roll.
 */

import { describe, it, expect } from "vitest";
import type { Character, Enemy, Weapon } from "@mythxengine/types";
import { validateRulesConfig } from "@mythxengine/types";
import { resolveAttack } from "../resolution/combat.js";
import { rollInitiative } from "../resolution/initiative.js";
import { createRulesContext, getDefaultRulesContext } from "../rules/context.js";
import { createRNG } from "../rng/index.js";

/** A d100 roll-under world whose attacks are checks. */
const ABILITIES = [
  { id: "COMBAT", name: "Combat", description: "", minValue: 0, maxValue: 99, defaultValue: 35 },
  { id: "SPEED", name: "Speed", description: "", minValue: 0, maxValue: 99, defaultValue: 30 },
];

const horror = (defense: "none" | "opposed" = "none") =>
  createRulesContext({
    abilities: {
      replace: [
        {
          id: "COMBAT",
          name: "Combat",
          description: "",
          minValue: 0,
          maxValue: 99,
          defaultValue: 35,
        },
        {
          id: "SPEED",
          name: "Speed",
          description: "",
          minValue: 0,
          maxValue: 99,
          defaultValue: 30,
        },
      ],
    },
    mechanics: {
      rollUnder: { enabled: true, dice: "d100" },
      combat: { attack: "check", defense, initiative: "check", defenseAbility: "SPEED" },
      // A band closes by *equalling* the one above it: `partial: -100`
      // would open a band that swallows every ordinary miss, and these
      // tests would stop seeing one (#790)
      outcomeThresholds: { criticalSuccess: 100, success: 0, partial: 0 },
    },
  });

const pistol: Weapon = { name: "Pistol", damage: "d10", ability: "COMBAT" };

function pc(id: string, combat = 35, speed = 30): Character {
  return {
    id,
    name: id,
    archetypeId: "test",
    abilities: { COMBAT: combat, SPEED: speed },
    hp: { current: 10, max: 10 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    equipment: { weapons: [], armor: null, gear: [] },
  } as unknown as Character;
}

function enemy(id: string, speed = 30): Enemy {
  return {
    id,
    name: id,
    description: "",
    abilities: { COMBAT: 40, SPEED: speed },
    hp: { current: 20, max: 20 },
    conditions: [],
    attacks: [pistol],
    armor: 0,
    threat: "standard",
  } as unknown as Enemy;
}

const attack = (seed: number, rules = horror(), attacker = pc("hero")) =>
  resolveAttack({
    attacker,
    defender: enemy("thing"),
    weapon: pistol,
    rng: createRNG(seed),
    rules,
  });

describe("an attack as a check", () => {
  it("rolls the world's test die against the attacker's own target", () => {
    const result = attack(1);
    // d100 roll-under: the target is the attacker's COMBAT, and the roll
    // that decides is the natural die rather than die + modifiers
    expect(result.target).toBe(35);
    expect(result.roll.natural).toBeLessThanOrEqual(100);
    expect(result.roll.total).toBe(result.roll.natural);
    expect(result.hit).toBe(result.roll.natural <= 35);
  });

  it("succeeds more often for a better character, over the same seeds", () => {
    const hits = (combat: number) =>
      [...Array(60).keys()].filter((s) => attack(s + 1, horror(), pc("hero", combat)).hit).length;
    // The bug this milestone exists for: bonuses used to make success harder
    expect(hits(70)).toBeGreaterThan(hits(20));
  });

  it("carries the test die's critical rules, not the d20 subset", () => {
    // Doubles are critical on a d100 (#782); a d20 attack never sees them
    const doubles = createRulesContext({
      abilities: {
        replace: [
          {
            id: "COMBAT",
            name: "Combat",
            description: "",
            minValue: 0,
            maxValue: 99,
            defaultValue: 35,
          },
        ],
      },
      mechanics: {
        rollUnder: { enabled: true, dice: "d100" },
        combat: { attack: "check", defense: "none", initiative: "d20" },
        criticals: { doubles: true },
      },
    });
    const seed = [...Array(400).keys()]
      .map((n) => n + 1)
      .find((n) => {
        const natural = attack(n, doubles).roll.natural;
        return natural % 11 === 0 && natural !== 0;
      });
    if (seed === undefined) throw new Error("no doubles seed in range");
    expect(attack(seed, doubles).critical).toBeDefined();
  });
});

describe("what counts as a critical", () => {
  // The fixture above pins criticalSuccess at 100 so margins never reach
  // it. At the DEFAULT thresholds a roll-under margin passes 10 on most
  // comfortable hits, and paying double damage for them is not what a d20
  // attack ever did — a critical is a fact about the roll (#788).
  const defaults = createRulesContext({
    abilities: { replace: ABILITIES },
    mechanics: {
      rollUnder: { enabled: true, dice: "d100" },
      combat: { attack: "check", defense: "none", initiative: "d20" },
      // A d100 ability score has no business being added to damage, and
      // leaving it on would drown the multiplier this test is watching
      damage: { addAbility: false },
      // No critical numbers at all, so any critical_success here can only
      // have come from the margin — which is the thing under test
      criticals: { successOn: [], failureOn: [] },
    },
  });

  it("doesn't multiply damage for a big margin at default thresholds", () => {
    const wide = pc("hero", 90);
    let checked = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const result = resolveAttack({
        attacker: wide,
        defender: enemy("thing"),
        weapon: pistol,
        rng: createRNG(seed),
        rules: defaults,
      });
      if (!result.hit || (result.margin ?? 0) < 10) continue;
      // A comfortable hit, well past the criticalSuccess threshold
      expect(result.outcome).toBe("critical_success");
      expect(result.critical).toBeUndefined();
      // d10 damage, undoubled, whatever the margin
      expect(result.damage).toBeLessThanOrEqual(10);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("still multiplies for the world's own critical numbers", () => {
    const onOne = createRulesContext({
      abilities: { replace: ABILITIES },
      mechanics: {
        rollUnder: { enabled: true, dice: "d100" },
        combat: { attack: "check", defense: "none", initiative: "d20" },
        criticals: { successOn: [1, 2, 3, 4, 5] },
      },
    });
    const seed = [...Array(400).keys()]
      .map((n) => n + 1)
      .find((n) => {
        const r = resolveAttack({
          attacker: pc("hero"),
          defender: enemy("thing"),
          weapon: pistol,
          rng: createRNG(n),
          rules: onOne,
        });
        return r.roll.natural >= 1 && r.roll.natural <= 5;
      });
    if (seed === undefined) throw new Error("no critical-natural seed in range");
    const result = resolveAttack({
      attacker: pc("hero"),
      defender: enemy("thing"),
      weapon: pistol,
      rng: createRNG(seed),
      rules: onOne,
    });
    expect(result.critical).toBe("hit");
  });
});

describe("opposed defense", () => {
  it("reports the defender's roll and lets a better defense turn a hit into a miss", () => {
    const rules = horror("opposed");
    let turned = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const result = attack(seed, rules);
      expect(result.defense).toBeDefined();
      expect(result.defense!.ability).toBe("SPEED");
      // A defender who succeeds by more than the attacker stops the hit
      if (result.defense!.success && result.defense!.margin > (result.margin ?? 0)) {
        expect(result.hit).toBe(false);
        turned++;
      }
    }
    expect(turned).toBeGreaterThan(0);
  });

  it("can't save the defender when the attack already missed", () => {
    const rules = horror("opposed");
    // Counted, because the body only asserts inside the branch. With the
    // partial band open this saw one critical failure across 80 seeds and
    // would have passed just as happily on none; it now sees 60 ordinary
    // misses, which is what it claims to cover (#790)
    let missed = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const result = attack(seed, rules);
      if (result.outcome === "failure" || result.outcome === "critical_failure") {
        expect(result.hit).toBe(false);
        missed++;
      }
    }
    expect(missed).toBeGreaterThan(0);
  });
});

describe("initiative as a check", () => {
  it("puts the characters who pass before the enemies and the rest after", () => {
    const rules = horror();
    const combatants = [pc("sharp", 35, 90), enemy("thing-1"), pc("slow", 35, 5), enemy("thing-2")];
    const order = rollInitiative(combatants, createRNG(3), rules);

    // The enemies keep their own order between them, wherever they sit
    expect(order.filter((id) => id.startsWith("thing"))).toEqual(["thing-1", "thing-2"]);
    // SPEED 90 beats SPEED 5 on a d100 roll-under far more often than not
    expect(order.indexOf("sharp")).toBeLessThan(order.indexOf("slow"));
    expect(order).toHaveLength(4);
  });

  it("still rolls a d20 in a world that didn't ask for checks", () => {
    const order = rollInitiative([pc("a"), enemy("b")], createRNG(1), getDefaultRulesContext());
    expect(order).toHaveLength(2);
  });
});

describe("validateRulesConfig", () => {
  it("refuses a defense target for attack checks in a roll-under world", () => {
    const errors = validateRulesConfig({
      mechanics: {
        rollUnder: { enabled: true, dice: "d100" },
        combat: { attack: "check", defense: "target", initiative: "check" },
      },
    });
    expect(errors.join("\n")).toContain('combat.defense "target" has no meaning');
  });

  it("allows a defense target where attacks roll a d20", () => {
    expect(
      validateRulesConfig({
        mechanics: {
          rollUnder: { enabled: true, dice: "d100" },
          combat: { attack: "d20", defense: "target", initiative: "d20" },
        },
      })
    ).toEqual([]);
  });
});
