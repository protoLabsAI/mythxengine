/**
 * Every stress tool honours the world's stressConfig (#798). Before this,
 * only take_rest read it; push, resist, flashback, recover and get_stress
 * always used the base defaults.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  IWorldPackManager,
  IEventBus,
  SessionState,
  StressConfig,
} from "@mythxengine/types";
import { createRulesContext } from "@mythxengine/engine";
import { pushRollTool, PushRollInputSchema } from "../stress/push-roll.js";
import { resistConsequenceTool } from "../stress/resist-consequence.js";
import { flashbackTool } from "../stress/flashback.js";
import { recoverStressTool } from "../stress/recover-stress.js";
import { getStressTool } from "../stress/get-stress.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function makeSession(stress?: { current: number; max: number }): SessionState {
  return {
    metadata: {
      id: "s1",
      name: "Stress config session",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed: 1, cursor: 0 },
    seq: 0,
    characters: {
      "char-1": {
        id: "char-1",
        name: "Marlowe",
        hp: { current: 7, max: 7 },
        abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
        ...(stress ? { stress } : {}),
      },
    },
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
}

function makeCtx(session: SessionState, stressConfig: Partial<StressConfig>) {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => createRulesContext({ mechanics: { stressConfig } })),
    eventBus,
  };
  const stressOf = () => sessions.get("s1")?.characters["char-1"]?.stress;
  return { ctx, stressOf };
}

describe("stress tools honour the world's stressConfig", () => {
  it("push_roll charges the world's pushCost and rolls its pushBonus", async () => {
    const { ctx, stressOf } = makeCtx(makeSession({ current: 0, max: 20 }), {
      pushCost: 3,
      pushBonus: "1d4",
    });

    const envelope = await pushRollTool.handler(
      PushRollInputSchema.parse({
        sessionId: "s1",
        characterId: "char-1",
        originalRoll: 8,
        originalMargin: -6,
      }),
      ctx
    );

    expect(stressOf()?.current).toBe(3);
    expect(envelope.result.bonusRoll.expression).toBe("1d4");
  });

  it("resist_consequence charges the world's severity cost", async () => {
    const { ctx, stressOf } = makeCtx(makeSession({ current: 0, max: 20 }), {
      resistSeverityCosts: { minor: 4, moderate: 5, severe: 6 },
      resistThreshold: 1000, // never reduced, so the cost is exact
    });

    await resistConsequenceTool.handler(
      { sessionId: "s1", characterId: "char-1", severity: "minor", resistAbility: "CON" },
      ctx
    );

    expect(stressOf()?.current).toBe(4);
  });

  it("resist_consequence reduces the cost at the world's resistThreshold", async () => {
    const { ctx, stressOf } = makeCtx(makeSession({ current: 0, max: 20 }), {
      resistSeverityCosts: { minor: 4, moderate: 5, severe: 6 },
      resistThreshold: -100, // always reduced: cost - 1
    });

    await resistConsequenceTool.handler(
      { sessionId: "s1", characterId: "char-1", severity: "minor", resistAbility: "CON" },
      ctx
    );

    expect(stressOf()?.current).toBe(3);
  });

  it("flashback charges the world's flashbackCost", async () => {
    const { ctx, stressOf } = makeCtx(makeSession({ current: 0, max: 20 }), { flashbackCost: 5 });

    await flashbackTool.handler(
      { sessionId: "s1", characterId: "char-1", description: "planted a charge earlier" },
      ctx
    );

    expect(stressOf()?.current).toBe(5);
  });

  it("recover_stress recovers the world's short-rest amount", async () => {
    const { ctx, stressOf } = makeCtx(makeSession({ current: 7, max: 20 }), {
      recoveryPerShortRest: 5,
    });

    await recoverStressTool.handler(
      { sessionId: "s1", characterId: "char-1", restType: "short" },
      ctx
    );

    expect(stressOf()?.current).toBe(2);
  });

  it("get_stress judges a safe push by the world's pushCost", async () => {
    const { ctx } = makeCtx(makeSession({ current: 6, max: 9 }), { pushCost: 4 });

    const output = await getStressTool.handler({ sessionId: "s1", characterId: "char-1" }, ctx);

    expect(output.canPushSafely).toBe(false); // 6 + 4 > 9; the old hard-coded 2 said true
  });

  it("a new stress tracker starts at the world's maxStress", async () => {
    const { ctx, stressOf } = makeCtx(makeSession(), { maxStress: 20, flashbackCost: 2 });

    await flashbackTool.handler(
      { sessionId: "s1", characterId: "char-1", description: "a first-session flashback" },
      ctx
    );

    expect(stressOf()).toEqual({ current: 2, max: 20 });
  });

  it("every tool that creates a tracker uses the world's maxStress", async () => {
    const config = { maxStress: 20 };
    const push = makeCtx(makeSession(), config);
    await pushRollTool.handler(
      PushRollInputSchema.parse({
        sessionId: "s1",
        characterId: "char-1",
        originalRoll: 8,
        originalMargin: -6,
      }),
      push.ctx
    );
    expect(push.stressOf()?.max).toBe(20);

    const resist = makeCtx(makeSession(), config);
    await resistConsequenceTool.handler(
      { sessionId: "s1", characterId: "char-1", severity: "minor", resistAbility: "CON" },
      resist.ctx
    );
    expect(resist.stressOf()?.max).toBe(20);

    const recover = makeCtx(makeSession(), config);
    await recoverStressTool.handler(
      { sessionId: "s1", characterId: "char-1", restType: "short" },
      recover.ctx
    );
    expect(recover.stressOf()?.max).toBe(20);

    const read = makeCtx(makeSession(), config);
    const output = await getStressTool.handler(
      { sessionId: "s1", characterId: "char-1" },
      read.ctx
    );
    expect(output.stress.max).toBe(20);
  });

  it("every tool that creates a tracker keeps the world's startingMinimum", async () => {
    const config = { maxStress: 20, startingMinimum: 2 };

    const flash = makeCtx(makeSession(), config);
    await flashbackTool.handler(
      { sessionId: "s1", characterId: "char-1", description: "a first-session flashback" },
      flash.ctx
    );
    expect(flash.stressOf()?.minimum).toBe(2);

    const push = makeCtx(makeSession(), config);
    await pushRollTool.handler(
      PushRollInputSchema.parse({
        sessionId: "s1",
        characterId: "char-1",
        originalRoll: 8,
        originalMargin: -6,
      }),
      push.ctx
    );
    expect(push.stressOf()?.minimum).toBe(2);

    const resist = makeCtx(makeSession(), config);
    await resistConsequenceTool.handler(
      { sessionId: "s1", characterId: "char-1", severity: "minor", resistAbility: "CON" },
      resist.ctx
    );
    expect(resist.stressOf()?.minimum).toBe(2);
  });

  it("flashback on a tracker-less character spends from the world's startingMinimum", async () => {
    const { ctx, stressOf } = makeCtx(makeSession(), {
      maxStress: 20,
      startingMinimum: 2,
      flashbackCost: 2,
    });

    const output = await flashbackTool.handler(
      { sessionId: "s1", characterId: "char-1", description: "a first-session flashback" },
      ctx
    );

    expect(output.stress.previous).toBe(2); // the minimum, not 0
    expect(stressOf()).toEqual({ current: 4, max: 20, minimum: 2 });
  });

  it("resist_consequence on a tracker-less character spends from the world's startingMinimum", async () => {
    const { ctx, stressOf } = makeCtx(makeSession(), {
      maxStress: 20,
      startingMinimum: 2,
      resistSeverityCosts: { minor: 4, moderate: 5, severe: 6 },
      resistThreshold: 1000, // never reduced, so the cost is exact
    });

    const envelope = await resistConsequenceTool.handler(
      { sessionId: "s1", characterId: "char-1", severity: "minor", resistAbility: "CON" },
      ctx
    );

    expect(envelope.state_delta.stress.previous).toBe(2); // the minimum, not 0
    expect(stressOf()).toEqual({ current: 6, max: 20, minimum: 2 });
  });

  it("get_stress scales its hint bands to the tracker's max", async () => {
    const { ctx } = makeCtx(makeSession({ current: 8, max: 20 }), {});

    const output = await getStressTool.handler({ sessionId: "s1", characterId: "char-1" }, ctx);

    expect(output.hint).toContain("feeling the pressure"); // 8/20 is not "severe" (that starts at 15)
  });
});
