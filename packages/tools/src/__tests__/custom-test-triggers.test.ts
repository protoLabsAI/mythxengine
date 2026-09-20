/**
 * Custom tests fire on their own and apply their effects (#785). A
 * panic-style test: after a critical failure it rolls one d20 against the
 * roller's stress, and on a failure the same roll picks the table row,
 * whose effects land on the session. Placeholder content only.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  IEventBus,
  IWorldPackManager,
  OutcomeEffect,
  SessionState,
  StressTracker,
  ToolContext,
} from "@mythxengine/types";
import {
  createRNG,
  createRulesContext,
  getDefaultRulesContext,
  type RulesContext,
} from "@mythxengine/engine";
import { isRollableStressAmount, validateRulesConfig } from "@mythxengine/types";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import { rollCustomTestTool } from "../dice/roll-custom-test.js";
import { applyOutcomeEffects } from "../custom-tests/apply-effects.js";
import type { TriggeredTest, TriggeredTestRun } from "../custom-tests/triggers.js";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

/** A triggered test that ran (and didn't fail) */
function ran(test: TriggeredTest | undefined): TriggeredTestRun {
  expect(test).toBeDefined();
  expect(test && "error" in test ? test.error : undefined).toBeUndefined();
  return test as TriggeredTestRun;
}

/** Rows keyed on the panic roll; each does something different */
const PANIC_ROWS = [
  {
    range: [1, 7] as [number, number],
    description: "Jumpy",
    effects: [{ type: "MODIFY_STRESS", amount: 1 }] as OutcomeEffect[],
  },
  {
    range: [8, 14] as [number, number],
    description: "Frozen",
    effects: [
      {
        type: "ADD_CONDITION",
        condition: { id: "frozen", name: "Frozen", description: "Can't act", duration: 1 },
      },
    ] as OutcomeEffect[],
  },
  {
    range: [15, 20] as [number, number],
    description: "Shaken",
    effects: [{ type: "MODIFY_MIN_STRESS", amount: 1 }] as OutcomeEffect[],
  },
];

const horror = (): RulesContext =>
  createRulesContext({
    mechanics: {
      stressConfig: { model: "penalty", startingStress: 2, startingMinimum: 2, maxStress: 20 },
    },
    customTests: {
      tests: [
        {
          id: "panic",
          name: "Panic Check",
          description: "Beat your stress on a d20",
          triggers: ["critical_failure", "manual"],
          roll: { dice: "d20", difficultyFormula: "{STRESS} + 1" },
          outcomes: {
            success: { description: "Keeps it together" },
            failure: {
              description: "Panics",
              table: { useCheckRoll: true, entries: PANIC_ROWS },
            },
          },
        },
      ],
    },
  });

function pc(stress: StressTracker = { current: 19, max: 20, minimum: 2 }): Character {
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
    stress,
  };
}

function setup(rules: RulesContext, seed = 1, character: Character = pc()) {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { pc: character },
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
  } as unknown as SessionState;
  const sessions = new Map<string, SessionState>([["s1", session]]);
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const publish = vi.fn();
  const eventBus: IEventBus = {
    publish,
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => rules),
    eventBus,
  };
  return { ctx, publish, saved: () => sessions.get("s1")! };
}

const witTest = (amount: number) =>
  RollTestInputSchema.parse({
    sessionId: "s1",
    characterId: "pc",
    ability: "WIT",
    modifiers: [{ source: "test", amount }],
  });

/** First session seed whose weighted WIT test lands on `outcome`. */
async function seedWhere(amount: number, outcome: string): Promise<number> {
  for (let seed = 1; seed <= 400; seed++) {
    const { ctx } = setup(getDefaultRulesContext(), seed);
    if ((await rollTestTool.handler(witTest(amount), ctx)).outcome === outcome) return seed;
  }
  throw new Error(`no ${outcome} seed in range`);
}

describe("a critical failure sets off the panic check", () => {
  // Stress 18: the failure adds 1 (19), so the panic target is 20 and it
  // fails on 1–19, which reaches every row
  const start = (): Character => pc({ current: 18, max: 20, minimum: 2 });

  /** The first crit-failure seed whose panic lands on each row */
  async function seedsByRow(): Promise<Record<string, number>> {
    const found: Record<string, number> = {};
    const critSeeds: number[] = [];
    for (let seed = 1; seed <= 2000 && critSeeds.length < 60; seed++) {
      const { ctx } = setup(getDefaultRulesContext(), seed, start());
      if ((await rollTestTool.handler(witTest(-30), ctx)).outcome === "critical_failure") {
        critSeeds.push(seed);
      }
    }
    for (const seed of critSeeds) {
      const { ctx } = setup(horror(), seed, start());
      const fired = (await rollTestTool.handler(witTest(-30), ctx)).state_delta.triggered_tests;
      const panic = fired?.[0] ? ran(fired[0]) : undefined;
      if (panic?.tableRoll && !(panic.tableRoll.result in found)) {
        found[panic.tableRoll.result] = seed;
      }
    }
    return found;
  }

  it("runs once, one d20 decides the check and the row, and each row's effect lands", async () => {
    const seeds = await seedsByRow();
    expect(Object.keys(seeds).sort()).toEqual(["Frozen", "Jumpy", "Shaken"]);

    for (const [row, seed] of Object.entries(seeds)) {
      const { ctx, publish, saved } = setup(horror(), seed, start());
      const envelope = await rollTestTool.handler(witTest(-30), ctx);
      expect(envelope.outcome).toBe("critical_failure");
      expect(envelope.state_delta.stress_gained?.current).toBe(19);
      const fired = envelope.state_delta.triggered_tests!;
      expect(fired).toHaveLength(1);
      const panic = ran(fired[0]);
      expect(panic).toMatchObject({ testId: "panic", target: 20, success: false });
      expect(panic.roll.dice).toBe("d20");
      expect(panic.tableRoll?.roll).toBe(panic.roll.natural);
      expect(panic.applied).toHaveLength(1);
      expect(panic.applied[0].applied).toBe(true);

      const after = saved().characters.pc;
      if (row === "Jumpy") expect(after.stress?.current).toBe(20);
      if (row === "Frozen") expect(after.conditions.map((c) => c.id)).toEqual(["frozen"]);
      if (row === "Shaken") expect(after.stress?.minimum).toBe(3);

      expect(envelope.summary).toMatch(new RegExp(`Panic Check failed: ${row}\\)$`));
      const events = publish.mock.calls.map(([, event]) => event);
      const resolved = events.find((e) => e.type === "CUSTOM_TEST_RESOLVED");
      expect(resolved?.payload).toMatchObject({ testId: "panic", critical: panic.critical });
    }
  });

  it("fires for a character's critical miss, not an enemy's", async () => {
    const enemy = {
      id: "thing",
      name: "The Thing",
      description: "",
      abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
      hp: { current: 50, max: 50 },
      conditions: [],
      attacks: [{ name: "Claw", damage: "d4", ability: "STR" }],
      armor: 0,
      threat: "standard" as const,
    };
    const shooter = { ...start(), equipment: { weapons: ["Pistol (d6)"], armor: null, gear: [] } };
    const attackSetup = (seed: number) => {
      const made = setup(horror(), seed, shooter);
      made.saved().enemies = { thing: structuredClone(enemy) };
      return made;
    };
    let checked = 0;
    for (let seed = 1; seed <= 600 && checked < 2; seed++) {
      const { ctx } = attackSetup(seed);
      const byPc = await attackTool.handler(
        AttackInputSchema.parse({ sessionId: "s1", attackerId: "pc", defenderId: "thing" }),
        ctx
      );
      if (byPc.outcome !== "critical_failure") continue;
      expect(byPc.state_delta.triggered_tests?.[0]?.testId).toBe("panic");
      const other = attackSetup(seed);
      const byEnemy = await attackTool.handler(
        AttackInputSchema.parse({ sessionId: "s1", attackerId: "thing", defenderId: "pc" }),
        other.ctx
      );
      expect(byEnemy.state_delta.triggered_tests).toBeUndefined();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("reports a test that can't run, and still saves the roll and the tests that did", async () => {
    const withBroken = () => {
      const panic = horror().rules.customTests[0];
      return createRulesContext({
        mechanics: {
          stressConfig: { model: "penalty", startingStress: 2, startingMinimum: 2, maxStress: 20 },
        },
        customTests: {
          tests: [
            // A formula naming a value nobody has: it throws when resolved
            {
              ...panic,
              id: "broken",
              name: "Broken",
              roll: { dice: "d20", difficultyFormula: "{NOPE} + 1" },
            },
            panic,
          ],
        },
      });
    };
    const seed = await seedWhere(-30, "critical_failure");
    const { ctx, saved } = setup(withBroken(), seed, start());
    const envelope = await rollTestTool.handler(witTest(-30), ctx);

    const [broken, panic] = envelope.state_delta.triggered_tests!;
    expect(broken).toMatchObject({ testId: "broken" });
    expect("error" in broken && broken.error).toMatch(/formula/i);
    expect(ran(panic).testId).toBe("panic");
    expect(envelope.summary).toMatch(/Broken couldn't run/);
    // The roll, its stress and the RNG were saved once
    expect(saved().characters.pc.stress?.current).toBeGreaterThanOrEqual(19);
    expect(saved().rng.cursor).toBeGreaterThan(0);
  });

  it("doesn't fire on a plain failure", async () => {
    const seed = await seedWhere(-30, "failure");
    const { ctx } = setup(horror(), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);
    expect(envelope.state_delta.triggered_tests).toBeUndefined();
  });

  it("doesn't fire in a world without triggered tests", async () => {
    const seed = await seedWhere(-30, "critical_failure");
    const { ctx } = setup(getDefaultRulesContext(), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);
    expect(envelope.state_delta.triggered_tests).toBeUndefined();
  });
});

describe("roll_custom_test applies its effects", () => {
  it("applies the row the check's roll picks, and reports it", async () => {
    // Stress 19: the panic check fails on anything but a 20
    for (let seed = 1; seed <= 40; seed++) {
      const { ctx, saved } = setup(horror(), seed);
      const result = await rollCustomTestTool.handler(
        { sessionId: "s1", characterId: "pc", testId: "panic" },
        ctx
      );
      if (result.success) continue;
      expect(result.tableRoll?.roll).toBe(result.roll.natural);
      expect(result.applied).toHaveLength(1);
      expect(result.applied![0].applied).toBe(true);
      const character = saved().characters.pc;
      const changed =
        character.conditions.length > 0 ||
        character.stress?.minimum === 3 ||
        character.stress?.current === 20;
      expect(changed).toBe(true);
      return;
    }
    throw new Error("no failing panic in range");
  });

  it("reads the roller's Wounds in a target formula", async () => {
    const rules = createRulesContext({
      mechanics: { health: { maxWounds: 3 } },
      customTests: {
        tests: [
          {
            id: "hold-on",
            name: "Hold On",
            description: "Harder the more hurt you are",
            triggers: ["manual"],
            roll: { dice: "d20", difficultyFormula: "{WOUNDS_MAX} * 10 + {WOUNDS}" },
            outcomes: { success: { description: "Holds" }, failure: { description: "Slips" } },
          },
        ],
      },
    });
    const wounded = { ...pc(), wounds: { current: 1, max: 3 } };
    const { ctx } = setup(rules, 1, wounded);
    const result = await rollCustomTestTool.handler(
      { sessionId: "s1", characterId: "pc", testId: "hold-on" },
      ctx
    );
    expect(result.target).toBe(31);

    // Before any Wound, the world's max stands in for the track
    const { ctx: fresh } = setup(rules, 1, pc());
    const unhurt = await rollCustomTestTool.handler(
      { sessionId: "s1", characterId: "pc", testId: "hold-on" },
      fresh
    );
    expect(unhurt.target).toBe(30);
  });
});

describe("applyOutcomeEffects", () => {
  const rules = horror();

  it("changes an ability within its range", () => {
    const character = pc();
    const [applied] = applyOutcomeEffects(
      character,
      [{ type: "MODIFY_ABILITY", ability: "WIT", amount: -9 }],
      rules,
      createRNG(1)
    );
    expect(applied.applied).toBe(true);
    // Clamped to the world's minimum for WIT
    expect(character.abilities.WIT).toBe(rules.rules.abilityMap.get("WIT")!.minValue);
  });

  it("reports stress past the max as not applied, and changes no ability", () => {
    // In a reduce_ability world the overflow is the GM's to place: an effect
    // doesn't know which ability is the relevant one
    const reducing = createRulesContext({
      mechanics: {
        stressConfig: { model: "penalty", maxStress: 20, overflow: "reduce_ability" },
      },
    });
    const character = pc({ current: 19, max: 20, minimum: 2 });
    const before = { ...character.abilities };
    const [applied] = applyOutcomeEffects(
      character,
      [{ type: "MODIFY_STRESS", amount: 3 }],
      reducing,
      createRNG(1)
    );
    expect(character.stress!.current).toBe(20);
    expect(character.abilities).toEqual(before);
    expect(applied.note).toContain("2 past the max, not applied");
    expect(applied.note).toContain("adjust_stress with `ability` applies it");
  });

  it("rolls dice for stress, and relieves it no lower than the minimum", () => {
    const character = pc({ current: 5, max: 20, minimum: 2 });
    applyOutcomeEffects(
      character,
      [{ type: "MODIFY_STRESS", amount: "-1d20" }],
      rules,
      createRNG(1)
    );
    expect(character.stress!.current).toBeGreaterThanOrEqual(2);
    expect(character.stress!.current).toBeLessThan(5);
  });

  it("reports effects that only last on a condition, and a duplicate condition, as not applied", () => {
    const character = pc();
    const frozen: OutcomeEffect = {
      type: "ADD_CONDITION",
      condition: { id: "frozen", name: "Frozen", description: "" },
    };
    const applied = applyOutcomeEffects(
      character,
      [{ type: "GRANT_ADVANTAGE", scope: "all" }, frozen, frozen],
      rules,
      createRNG(1)
    );
    expect(applied.map((a) => a.applied)).toEqual([false, true, false]);
    expect(applied[0].note).toMatch(/wrap it in ADD_CONDITION/);
    expect(character.conditions).toHaveLength(1);
    expect(character.conditions[0].duration).toBe("permanent");
  });

  it("takes numbers written as strings, and reports a gain at the max as not applied", () => {
    const character = pc({ current: 10, max: 20, minimum: 2 });
    const [gain] = applyOutcomeEffects(
      character,
      [{ type: "MODIFY_STRESS", amount: "+2" }],
      rules,
      createRNG(1)
    );
    expect(gain.applied).toBe(true);
    expect(character.stress!.current).toBe(12);

    const full = pc({ current: 20, max: 20 });
    const [capped] = applyOutcomeEffects(
      full,
      [{ type: "MODIFY_STRESS", amount: 1 }],
      rules,
      createRNG(1)
    );
    expect(capped.applied).toBe(false);
    expect(capped.note).toMatch(/past the max/);
  });

  it("rolls every amount before changing anything", () => {
    const character = pc({ current: 5, max: 20, minimum: 2 });
    expect(() =>
      applyOutcomeEffects(
        character,
        [
          { type: "MODIFY_MIN_STRESS", amount: 3 },
          { type: "MODIFY_STRESS", amount: "lots" },
        ],
        rules,
        createRNG(1)
      )
    ).toThrow(/is not a stress amount/);
    expect(character.stress).toEqual({ current: 5, max: 20, minimum: 2 });
  });

  it("is checked by validateRulesConfig for amounts it couldn't roll", () => {
    expect(
      validateRulesConfig({
        customTests: {
          tests: [
            {
              id: "panic",
              name: "Panic",
              description: "",
              triggers: ["manual"],
              roll: { dice: "d20" },
              outcomes: {
                failure: {
                  description: "Panics",
                  effects: [
                    { type: "MODIFY_STRESS", amount: "lots" },
                    { type: "MODIFY_STRESS", amount: "-1d6" },
                  ],
                },
              },
            },
          ],
        },
      })
    ).toEqual([
      'Custom test panic: the failure outcome\'s stress amount "lots" is not a number or dice',
    ]);
  });

  it("accepts exactly the amounts the roller can roll", () => {
    for (const ok of [3, "3", "+2", "-2", "1d10", "d6", "-1d6", "2d6+1", " 1d4 "]) {
      expect(isRollableStressAmount(ok), String(ok)).toBe(true);
    }
    for (const bad of ["1d6 + 2", "- 2", "0d6", "1d101", "101d6", "1d6+STR", "lots", 2.5]) {
      expect(isRollableStressAmount(bad), String(bad)).toBe(false);
    }
  });
});
