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
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import { rollCustomTestTool } from "../dice/roll-custom-test.js";
import { applyOutcomeEffects } from "../custom-tests/apply-effects.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createRNG } from "@mythxengine/engine";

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
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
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
  it("runs once, one d20 decides the check and the row, and the row's effects land", async () => {
    const seed = await seedWhere(-30, "critical_failure");
    const { ctx, publish, saved } = setup(horror(), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);

    expect(envelope.outcome).toBe("critical_failure");
    const fired = envelope.state_delta.triggered_tests;
    expect(fired).toHaveLength(1);
    const panic = fired![0];
    expect(panic.testId).toBe("panic");
    expect(panic.roll.dice).toBe("d20");
    // The failure added 1 stress first (19 → 20), so the panic target is 21
    expect(envelope.state_delta.stress_gained?.current).toBe(20);
    expect(panic.target).toBe(21);
    expect(panic.success).toBe(false);
    expect(panic.tableRoll?.roll).toBe(panic.roll.natural);

    const row = PANIC_ROWS.find(
      (r) => panic.roll.natural >= r.range[0] && panic.roll.natural <= r.range[1]
    )!;
    expect(panic.tableRoll?.result).toBe(row.description);
    expect(panic.applied.every((a) => a.applied)).toBe(true);
    const after = saved().characters.pc;
    if (row.description === "Frozen") {
      expect(after.conditions.map((c) => c.id)).toEqual(["frozen"]);
    } else if (row.description === "Shaken") {
      expect(after.stress?.minimum).toBe(3);
    } else {
      // Already at the max: the extra stress goes past it
      expect(after.stress?.current).toBe(20);
    }

    expect(envelope.summary).toMatch(new RegExp(`Panic Check failed: ${row.description}\\)$`));
    const types = publish.mock.calls.map(([, event]) => event.type);
    expect(types).toContain("CUSTOM_TEST_RESOLVED");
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

  it("rolls dice for stress, and relieves it no lower than the minimum", () => {
    const character = pc({ current: 5, max: 20, minimum: 2 });
    applyOutcomeEffects(character, [{ type: "MODIFY_STRESS", amount: "-1d20" }], rules, createRNG(1));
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
});
