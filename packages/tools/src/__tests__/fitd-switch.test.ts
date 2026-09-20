/**
 * Tools honour mechanics.fitd (#789): a world without the Forged-in-the-Dark
 * layer gets no position/effect, no GM-move suggestions, no push offer, no
 * clock auto-tick, and no stress spends.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ActiveClock,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { pushRollTool, PushRollInputSchema } from "../stress/push-roll.js";
import {
  resistConsequenceTool,
  ResistConsequenceInputSchema,
} from "../stress/resist-consequence.js";
import { flashbackTool } from "../stress/flashback.js";
import { getStressTool } from "../stress/get-stress.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

const OFF = { positionEffect: false, gmMoves: false, stressSpends: false, clockAutoTick: false };

function clock(): ActiveClock {
  return {
    clockId: "alarm",
    situationId: "s",
    name: "Alarm",
    doom: "Security arrives",
    currentStage: 0,
    startedAt: { day: 1, hour: 8, minute: 0 },
    paused: false,
    playerVisible: false,
    totalStages: 4,
    stages: [0, 1, 2, 3].map((i) => ({
      id: `stage-${i}`,
      name: `Stage ${i}`,
      description: "",
      trigger: {},
      consequences: {},
      reversible: false,
    })),
  };
}

function setup(rules: RulesContext, seed = 3) {
  const pc = {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 0, AGI: 0, WIT: -5, CON: 0 },
    hp: { current: 10, max: 10 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    archetypeId: "test",
    equipment: { weapons: ["Pipe (d6)"], armor: null, gear: [] },
    stress: { current: 0, max: 9 },
  };
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { pc },
    npcs: {},
    enemies: {
      thing: {
        id: "thing",
        name: "The Thing",
        description: "",
        abilities: { STR: 0, AGI: 5, WIT: 0, CON: 0 },
        hp: { current: 30, max: 30 },
        conditions: [],
        attacks: [],
        armor: 0,
        threat: "standard",
      },
    },
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    activeClocks: [clock()],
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
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => rules),
    eventBus,
  };
  const clockStage = () => sessions.get("s1")?.activeClocks?.[0].currentStage;
  return { ctx, clockStage };
}

// WIT -5 against "extreme" (20) on a d20 can't succeed, so these rolls land on
// a failure: the outcome where the FitD layer offers the most.
const failingTest = RollTestInputSchema.parse({
  sessionId: "s1",
  characterId: "pc",
  ability: "WIT",
  difficulty: "extreme",
  autoTickClockIds: ["alarm"],
});

describe("roll_test without the FitD layer", () => {
  it("offers no position, effect, GM moves, push or clock tick", async () => {
    const { ctx, clockStage } = setup(createRulesContext({ mechanics: { fitd: OFF } }));
    const envelope = await rollTestTool.handler(failingTest, ctx);

    expect(["failure", "critical_failure"]).toContain(envelope.outcome);
    expect(envelope.result.position).toBeUndefined();
    expect(envelope.result.effectLevel).toBeUndefined();
    // No moves or guidance; the clock it didn't tick comes back to tick by hand
    expect(envelope.suggested_next).toEqual({ tick_clocks: ["alarm"] });
    expect(envelope.state_delta.push_available).toBe(false);
    expect(envelope.state_delta.clocks_ticked).toBeUndefined();
    expect(clockStage()).toBe(0);
    // Still a roll-over world, so the difficulty level stays; position goes
    expect(envelope.summary).toMatch(/\(extreme\)$/);
  });

  it("offers all of it in the default world", async () => {
    const { ctx, clockStage } = setup(getDefaultRulesContext());
    const envelope = await rollTestTool.handler(failingTest, ctx);

    expect(envelope.result.position).toBe("risky");
    expect(envelope.suggested_next.gm_moves?.length).toBeGreaterThan(0);
    expect(envelope.suggested_next.tick_clocks).toBeUndefined();
    expect(envelope.state_delta.push_available).toBe(envelope.outcome === "failure");
    expect(clockStage()).toBe(1);
  });
});

describe("roll_test turns each part off on its own", () => {
  const withOnly = (flag: keyof typeof OFF) =>
    setup(createRulesContext({ mechanics: { fitd: { [flag]: false } } }));

  it("positionEffect: no position or effect, but GM moves without a position in them", async () => {
    const { ctx, clockStage } = withOnly("positionEffect");
    const envelope = await rollTestTool.handler(failingTest, ctx);

    expect(envelope.result.position).toBeUndefined();
    expect(envelope.result.effectLevel).toBeUndefined();
    expect(envelope.suggested_next.gm_moves?.length).toBeGreaterThan(0);
    expect(envelope.suggested_next.consequence_guidance).toMatch(/^Failure\. Apply a moderate/);
    expect(envelope.suggested_next.consequence_guidance).not.toMatch(/position/);
    expect(clockStage()).toBe(1);
  });

  it("gmMoves: no moves or guidance, the rest stays", async () => {
    const { ctx, clockStage } = withOnly("gmMoves");
    const envelope = await rollTestTool.handler(failingTest, ctx);

    expect(envelope.suggested_next.gm_moves).toBeUndefined();
    expect(envelope.suggested_next.consequence_guidance).toBeUndefined();
    expect(envelope.suggested_next.tick_clocks).toBeUndefined();
    expect(envelope.result.position).toBe("risky");
    expect(clockStage()).toBe(1);
  });

  it("stressSpends: no push offer, the rest stays", async () => {
    const { ctx, clockStage } = withOnly("stressSpends");
    const envelope = await rollTestTool.handler(failingTest, ctx);

    expect(envelope.state_delta.push_available).toBe(false);
    expect(envelope.suggested_next.gm_moves?.length).toBeGreaterThan(0);
    expect(clockStage()).toBe(1);
  });

  it("clockAutoTick: no tick, the rest stays", async () => {
    const { ctx, clockStage } = withOnly("clockAutoTick");
    const envelope = await rollTestTool.handler(failingTest, ctx);

    expect(envelope.state_delta.clocks_ticked).toBeUndefined();
    expect(clockStage()).toBe(0);
    expect(envelope.suggested_next.tick_clocks).toEqual(["alarm"]);
    expect(envelope.suggested_next.gm_moves?.length).toBeGreaterThan(0);
  });
});

const attackInput = AttackInputSchema.parse({
  sessionId: "s1",
  attackerId: "pc",
  defenderId: "thing",
  autoTickClockIds: ["alarm"],
});

/** A session seed whose attack misses in the default world. */
async function missingSeed(): Promise<number> {
  for (let seed = 1; seed <= 60; seed++) {
    const { ctx } = setup(getDefaultRulesContext(), seed);
    const envelope = await attackTool.handler(attackInput, ctx);
    if (envelope.outcome === "failure") return seed;
  }
  throw new Error("no missing seed in range");
}

describe("attack without the FitD layer", () => {
  it("offers no position, effect, GM moves or clock tick on a miss", async () => {
    const seed = await missingSeed();
    const { ctx, clockStage } = setup(createRulesContext({ mechanics: { fitd: OFF } }), seed);
    const envelope = await attackTool.handler(attackInput, ctx);

    // Same seed, same dice: the miss is what the default world offers moves on
    expect(envelope.outcome).toBe("failure");
    expect(envelope.result.position).toBeUndefined();
    expect(envelope.result.effectLevel).toBeUndefined();
    expect(envelope.suggested_next).toEqual({ tick_clocks: ["alarm"] });
    expect(clockStage()).toBe(0);
  });

  it("offers them on the same miss in the default world", async () => {
    const seed = await missingSeed();
    const { ctx, clockStage } = setup(getDefaultRulesContext(), seed);
    const envelope = await attackTool.handler(attackInput, ctx);

    expect(envelope.result.position).toBe("risky");
    expect(envelope.suggested_next.gm_moves?.length).toBeGreaterThan(0);
    expect(clockStage()).toBe(1);
  });
});

describe("stress spends in a world without them", () => {
  const rules = () => createRulesContext({ mechanics: { fitd: { stressSpends: false } } });
  const refusal = /isn't part of this world's rules: it doesn't spend stress/;

  it("refuses push_roll", async () => {
    const { ctx } = setup(rules());
    await expect(
      pushRollTool.handler(
        PushRollInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          originalRoll: 3,
          originalMargin: -8,
        }),
        ctx
      )
    ).rejects.toThrow(refusal);
  });

  it("refuses resist_consequence", async () => {
    const { ctx } = setup(rules());
    await expect(
      resistConsequenceTool.handler(
        ResistConsequenceInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          severity: "minor",
          resistAbility: "CON",
        }),
        ctx
      )
    ).rejects.toThrow(refusal);
  });

  it("never calls a push safe in get_stress", async () => {
    const { ctx } = setup(rules());
    const status = await getStressTool.handler({ sessionId: "s1", characterId: "pc" }, ctx);
    expect(status.canPushSafely).toBe(false);
    const { ctx: defaultCtx } = setup(getDefaultRulesContext());
    const defaults = await getStressTool.handler(
      { sessionId: "s1", characterId: "pc" },
      defaultCtx
    );
    expect(defaults.canPushSafely).toBe(true);
  });

  it("refuses flashback", async () => {
    const { ctx } = setup(rules());
    await expect(
      flashbackTool.handler(
        { sessionId: "s1", characterId: "pc", description: "planted a charge" },
        ctx
      )
    ).rejects.toThrow(refusal);
  });
});
