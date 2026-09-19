/**
 * A world can turn the Forged-in-the-Dark layer off (#789). In the engine
 * that means no position/effect on results and no effect-scaled damage.
 */

import { describe, it, expect } from "vitest";
import { resolveRules, type Character, type Enemy } from "@mythxengine/types";
import { resolveTest } from "../resolution/test.js";
import { resolveAttack } from "../resolution/combat.js";
import {
  createRulesContext,
  getDefaultRulesContext,
  getFitd,
  type RulesContext,
} from "../rules/context.js";
import { createRNG } from "../rng/index.js";

function character(): Character {
  return {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 3, AGI: 1, WIT: 0, CON: 1 },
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

function target(): Enemy {
  return {
    id: "thing",
    name: "The Thing",
    description: "",
    abilities: { STR: 0, AGI: -5, WIT: 0, CON: 0 },
    hp: { current: 500, max: 500 },
    conditions: [],
    attacks: [],
    armor: 0,
    threat: "standard",
  };
}

const noFramingRules = () => createRulesContext({ mechanics: { fitd: { positionEffect: false } } });

function attack(seed: number, effectLevel: "limited" | "great", rules: RulesContext) {
  return resolveAttack({
    attacker: character(),
    defender: target(),
    weapon: { name: "Pipe", damage: "d10", ability: "STR" },
    rng: createRNG(seed),
    rules,
    effectLevel,
  });
}

/** A seed whose attack lands a full hit, so damage is rolled and applied. */
function hittingSeed(rules: RulesContext): number {
  const seed = [...Array(60).keys()]
    .map((s) => s + 1)
    .find((s) => attack(s, "great", rules).outcome === "success");
  if (seed === undefined) throw new Error("no hitting seed in range");
  return seed;
}

describe("mechanics.fitd", () => {
  it("defaults to the whole layer on", () => {
    expect(resolveRules(undefined).mechanics.fitd).toEqual({
      positionEffect: true,
      gmMoves: true,
      stressSpends: true,
      clockAutoTick: true,
    });
    expect(getFitd(getDefaultRulesContext()).stressSpends).toBe(true);
  });

  it("reads a flag a hand-built context leaves out as on", () => {
    const ctx = createRulesContext();
    (ctx.rules.mechanics as { fitd: unknown }).fitd = { stressSpends: false };
    expect(getFitd(ctx)).toEqual({
      positionEffect: true,
      gmMoves: true,
      stressSpends: false,
      clockAutoTick: true,
    });
  });

  it("turns parts off independently", () => {
    expect(resolveRules({ mechanics: { fitd: { stressSpends: false } } }).mechanics.fitd).toEqual({
      positionEffect: true,
      gmMoves: true,
      stressSpends: false,
      clockAutoTick: true,
    });
  });
});

describe("without position and effect", () => {
  it("leaves them off test results", () => {
    const result = resolveTest({
      character: character(),
      ability: "STR",
      difficulty: 12,
      position: "desperate",
      effectLevel: "great",
      rng: createRNG(1),
      rules: noFramingRules(),
    });
    expect(result.position).toBeUndefined();
    expect(result.effectLevel).toBeUndefined();
  });

  it("doesn't scale attack damage by effect", () => {
    const rules = noFramingRules();
    const seed = hittingSeed(rules);
    const limited = attack(seed, "limited", rules);
    const great = attack(seed, "great", rules);
    expect(great.damage).toBe(limited.damage);
    expect(great.position).toBeUndefined();
    expect(great.effectLevel).toBeUndefined();
  });

  it("still scales it in the default world", () => {
    const rules = getDefaultRulesContext();
    // The same seed rolls the same dice, so only the effect level differs
    const seed = hittingSeed(rules);
    const limited = attack(seed, "limited", rules);
    const great = attack(seed, "great", rules);
    expect(great.damage!).toBeGreaterThan(limited.damage!);
    expect(great.effectLevel).toBe("great");
  });
});
