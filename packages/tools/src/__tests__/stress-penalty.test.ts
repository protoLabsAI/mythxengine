/**
 * Stress as a penalty in the tools (#784): a failed roll_test adds stress,
 * overflow follows the world's rule, rest stops at the minimum,
 * adjust_stress is the GM's lever, and custom tests read {STRESS}.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  IEventBus,
  IWorldPackManager,
  SessionState,
  StressConfig,
  StressTracker,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import { rollCustomTestTool } from "../dice/roll-custom-test.js";
import { createCharacterTool, CreateCharacterInputSchema } from "../characters/create-character.js";
import { recoverStressTool } from "../stress/recover-stress.js";
import { getStressTool } from "../stress/get-stress.js";
import { adjustStressTool, AdjustStressInputSchema } from "../stress/adjust-stress.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

/** A penalty-model world: stress and its minimum start at 2, max 20. */
function penalty(overrides: Partial<StressConfig> = {}): RulesContext {
  return createRulesContext({
    mechanics: {
      stressConfig: {
        model: "penalty",
        startingStress: 2,
        startingMinimum: 2,
        maxStress: 20,
        ...overrides,
      },
    },
    customTests: {
      tests: [
        {
          id: "nerve",
          name: "Nerve",
          description: "Beat your stress on a d20",
          triggers: ["manual"],
          roll: { dice: "d20", difficultyFormula: "{STRESS} + 1" },
          outcomes: {
            success: { description: "Holds it together" },
            failure: { description: "Cracks" },
          },
        },
      ],
    },
  });
}

function pc(stress?: StressTracker): Character {
  return {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 0, AGI: 0, WIT: 2, CON: 0 },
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
    ...(stress ? { stress } : {}),
  };
}

function setup(rules: RulesContext, character: Character | null = pc(), seed = 1) {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: character ? { pc: character } : {},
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
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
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

/** A WIT test weighted so its outcome is decided by the modifier. */
const witTest = (amount: number) =>
  RollTestInputSchema.parse({
    sessionId: "s1",
    characterId: "pc",
    ability: "WIT",
    modifiers: [{ source: "test", amount }],
  });

const FAILED = ["failure", "critical_failure"];

/** First session seed whose weighted WIT test lands in `outcomes`. */
async function seedWhere(amount: number, outcomes: string[]): Promise<number> {
  for (let seed = 1; seed <= 60; seed++) {
    const { ctx } = setup(getDefaultRulesContext(), pc(), seed);
    if (outcomes.includes((await rollTestTool.handler(witTest(amount), ctx)).outcome)) return seed;
  }
  throw new Error("no seed in range");
}

describe("roll_test in a penalty world", () => {
  it("adds stress on a failure, reports it, and saves it", async () => {
    const seed = await seedWhere(-30, FAILED);
    const { ctx, publish, saved } = setup(penalty(), pc({ current: 5, max: 20, minimum: 2 }), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);

    expect(FAILED).toContain(envelope.outcome);
    expect(envelope.state_delta.stress_gained).toEqual({
      previous: 5,
      current: 6,
      max: 20,
      minimum: 2,
      gained: 1,
      overflow: 0,
    });
    expect(envelope.summary).toMatch(/\(\+1 stress\)$/);
    expect(saved().characters.pc.stress?.current).toBe(6);
    const events = publish.mock.calls.map(([, event]) => event);
    const stressEvents = events.filter((event) => event.type === "STRESS_CHANGED");
    expect(stressEvents).toHaveLength(1);
    expect(stressEvents[0].payload).toMatchObject({ newStress: 6, reason: "failure" });
    // The stress follows the roll it came from
    const types = events.map((event) => event.type);
    expect(types.indexOf("TEST_RESOLVED")).toBeLessThan(types.indexOf("STRESS_CHANGED"));
  });

  it("starts a tracker from the world's values for a character without one", async () => {
    const seed = await seedWhere(-30, FAILED);
    const { ctx, saved } = setup(penalty(), pc(), seed);
    await rollTestTool.handler(witTest(-30), ctx);
    expect(saved().characters.pc.stress).toEqual({ current: 3, max: 20, minimum: 2 });
  });

  it("adds nothing on a success", async () => {
    const seed = await seedWhere(30, ["success", "critical_success"]);
    const { ctx, saved } = setup(penalty(), pc({ current: 5, max: 20 }), seed);
    const envelope = await rollTestTool.handler(witTest(30), ctx);
    expect(envelope.state_delta.stress_gained).toBeUndefined();
    expect(saved().characters.pc.stress?.current).toBe(5);
  });

  it("uses the world's gainOnFailure", async () => {
    const seed = await seedWhere(-30, FAILED);
    const { ctx } = setup(penalty({ gainOnFailure: 3 }), pc({ current: 5, max: 20 }), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);
    expect(envelope.state_delta.stress_gained?.gained).toBe(3);
  });

  it("takes stress past the max off the tested ability with reduce_ability", async () => {
    const seed = await seedWhere(-30, FAILED);
    const { ctx, publish, saved } = setup(
      penalty({ overflow: "reduce_ability" }),
      pc({ current: 20, max: 20 }),
      seed
    );
    const envelope = await rollTestTool.handler(witTest(-30), ctx);

    expect(envelope.state_delta.stress_gained).toMatchObject({
      gained: 0,
      overflow: 1,
      abilityReduced: { ability: "WIT", by: 1, value: 1 },
    });
    expect(envelope.summary).toMatch(/\(WIT -1 from stress past the max\)$/);
    expect(saved().characters.pc.abilities.WIT).toBe(1);
    const updates = publish.mock.calls
      .map(([, event]) => event)
      .filter((event) => event.type === "CHARACTER_UPDATED");
    expect(JSON.stringify(updates.map((u) => u.payload))).toContain("abilityReduced");
  });

  it("drops it with cap", async () => {
    const seed = await seedWhere(-30, FAILED);
    const { ctx, saved } = setup(penalty({ overflow: "cap" }), pc({ current: 20, max: 20 }), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);

    expect(envelope.state_delta.stress_gained).toMatchObject({ gained: 0, overflow: 1 });
    expect(envelope.state_delta.stress_gained?.abilityReduced).toBeUndefined();
    expect(envelope.summary).toMatch(/\(stress at max\)$/);
    expect(saved().characters.pc.abilities.WIT).toBe(2);
  });

  it("never changes stress on a failure in the default (currency) world", async () => {
    const seed = await seedWhere(-30, FAILED);
    const { ctx, saved } = setup(getDefaultRulesContext(), pc({ current: 5, max: 9 }), seed);
    const envelope = await rollTestTool.handler(witTest(-30), ctx);
    expect(envelope.state_delta.stress_gained).toBeUndefined();
    expect(saved().characters.pc.stress?.current).toBe(5);
  });
});

describe("create_character", () => {
  const create = (rules: RulesContext, input: Record<string, unknown> = {}) => {
    const { ctx, saved } = setup(rules, null);
    return createCharacterTool
      .handler(
        CreateCharacterInputSchema.parse({ sessionId: "s1", id: "pc", name: "Vasquez", ...input }),
        ctx
      )
      .then(() => saved().characters.pc);
  };

  it("gives every character the world's stress in a penalty world", async () => {
    expect((await create(penalty())).stress).toEqual({ current: 2, max: 20, minimum: 2 });
  });

  it("starts a tracker only when asked in the default world, at 0 of 9", async () => {
    expect((await create(getDefaultRulesContext())).stress).toBeUndefined();
    expect((await create(getDefaultRulesContext(), { initializeStress: true })).stress).toEqual({
      current: 0,
      max: 9,
    });
    expect(
      (await create(getDefaultRulesContext(), { initializeStress: true, maxStress: 12 })).stress
    ).toEqual({ current: 0, max: 12 });
  });
});

describe("recovery and get_stress", () => {
  it("rests no lower than the minimum, and reports it", async () => {
    const { ctx, saved } = setup(penalty(), pc({ current: 9, max: 20, minimum: 3 }));
    const result = await recoverStressTool.handler(
      { sessionId: "s1", characterId: "pc", restType: "long" },
      ctx
    );
    expect(result.stress).toEqual({ previous: 9, current: 3, max: 20, minimum: 3, recovered: 6 });
    expect(saved().characters.pc.stress?.current).toBe(3);
  });

  it("never takes a new tracker below the world's starting minimum", async () => {
    const { ctx, saved } = setup(penalty(), pc());
    const result = await recoverStressTool.handler(
      { sessionId: "s1", characterId: "pc", restType: "long" },
      ctx
    );
    expect(result.stress).toMatchObject({ previous: 2, current: 2, minimum: 2, recovered: 0 });
    expect(saved().characters.pc.stress).toEqual({ current: 2, max: 20, minimum: 2 });
  });

  it("reports the minimum and a penalty-world hint at the max", async () => {
    const { ctx } = setup(
      penalty({ overflow: "reduce_ability" }),
      pc({ current: 20, max: 20, minimum: 4 })
    );
    const status = await getStressTool.handler({ sessionId: "s1", characterId: "pc" }, ctx);
    expect(status.stress).toEqual({ current: 20, max: 20, minimum: 4 });
    expect(status.hint).toMatch(/comes off an ability instead/);
    expect(status.hint).not.toMatch(/trauma/);
    expect(status.hint).toMatch(/Minimum stress 4\./);
  });
});

describe("adjust_stress", () => {
  const adjust = (ctx: ToolContext, input: Record<string, unknown>) =>
    adjustStressTool.handler(
      AdjustStressInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        reason: "test",
        ...input,
      }),
      ctx
    );

  it("adds rolled stress and advances the RNG", async () => {
    const { ctx, saved } = setup(penalty(), pc({ current: 2, max: 20, minimum: 2 }));
    const result = await adjust(ctx, { amount: "1d10" });

    expect(result.rolled?.expression).toBe("1d10");
    expect(result.rolled?.total).toBeGreaterThanOrEqual(1);
    expect(result.stress.current).toBe(2 + result.rolled!.total);
    expect(saved().rng.cursor).toBeGreaterThan(0);
  });

  it("relieves stress no lower than the minimum", async () => {
    const { ctx } = setup(penalty(), pc({ current: 6, max: 20, minimum: 3 }));
    expect((await adjust(ctx, { amount: -10 })).stress).toMatchObject({ current: 3, minimum: 3 });
  });

  it("takes numbers sent as strings, and relieves rolled stress", async () => {
    const { ctx } = setup(penalty(), pc({ current: 10, max: 20, minimum: 2 }));
    expect((await adjust(ctx, { amount: "3" })).stress.current).toBe(13);
    expect((await adjust(ctx, { amount: "-2" })).stress.current).toBe(11);
    const relieved = await adjust(ctx, { amount: "-1d6" });
    expect(relieved.rolled?.total).toBeLessThan(0);
    expect(relieved.stress.current).toBe(11 + relieved.rolled!.total);
  });

  it("refuses dice it can't roll before changing anything", async () => {
    const { ctx, saved } = setup(penalty(), pc({ current: 2, max: 20, minimum: 2 }));
    await expect(adjust(ctx, { minimum: 3, amount: "1d6+STR" })).rejects.toThrow(
      /names an ability/
    );
    await expect(adjust(ctx, { minimum: 3, amount: "lots" })).rejects.toThrow(/Invalid dice/);
    // Same object the session manager hands out: nothing moved
    expect(saved().characters.pc.stress).toEqual({ current: 2, max: 20, minimum: 2 });
    expect(saved().rng.cursor).toBe(0);
  });

  it("is only offered in worlds where stress is a penalty", async () => {
    const input = AdjustStressInputSchema.parse({
      sessionId: "s1",
      characterId: "pc",
      amount: 1,
      reason: "test",
    });
    const currency = setup(getDefaultRulesContext());
    expect(await adjustStressTool.gate!(input, currency.ctx)).toMatchObject({ allow: false });
    const penaltyWorld = setup(penalty());
    expect(await adjustStressTool.gate!(input, penaltyWorld.ctx)).toEqual({ allow: true });
  });

  it("raises the minimum, lifting stress to it", async () => {
    const { ctx, saved } = setup(penalty(), pc({ current: 2, max: 20, minimum: 2 }));
    const result = await adjust(ctx, { minimum: 1 });
    expect(result.stress).toEqual({ previous: 2, current: 3, max: 20, minimum: 3 });
    expect(saved().characters.pc.stress).toEqual({ current: 3, max: 20, minimum: 3 });
  });

  it("takes overflow off the named ability, or reports it without one", async () => {
    const reduce = penalty({ overflow: "reduce_ability" });
    const named = setup(reduce, pc({ current: 19, max: 20 }));
    const applied = await adjust(named.ctx, { amount: 3, ability: "WIT" });
    expect(applied).toMatchObject({
      overflow: 2,
      abilityReduced: { ability: "WIT", by: 2, value: 0 },
    });

    const unnamed = setup(reduce, pc({ current: 19, max: 20 }));
    const reported = await adjust(unnamed.ctx, { amount: 3 });
    expect(reported.overflow).toBe(2);
    expect(reported.abilityReduced).toBeUndefined();
    expect(reported.hint).toMatch(/take it off the most relevant ability/);
  });

  it("refuses a call that changes nothing, and an unknown ability", async () => {
    const { ctx } = setup(penalty(), pc());
    await expect(adjust(ctx, {})).rejects.toThrow(/amount of stress, a change to the minimum/);
    await expect(adjust(ctx, { amount: 1, ability: "SAN" })).rejects.toThrow(
      /Unknown ability "SAN"/
    );
  });
});

describe("roll_custom_test with {STRESS}", () => {
  it("sets the target from the character's stress", async () => {
    const { ctx } = setup(penalty(), pc({ current: 12, max: 20 }));
    const result = await rollCustomTestTool.handler(
      { sessionId: "s1", characterId: "pc", testId: "nerve" },
      ctx
    );
    expect(result.target).toBe(13);
  });
});
