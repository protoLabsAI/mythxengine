/**
 * tick_clock doom-branch flag consequences
 *
 * Regression for #941: when a clock reaches doom through tick_clock, the
 * doom branch must apply BOTH setFlags and removeFlags from the final
 * stage's consequences — the automatic path (autoTickClocks) applies
 * both, so the manual path must match or the same clock produces
 * different world state depending on which path ticked it.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  IWorldPackManager,
  IEventBus,
  SessionState,
  ActiveClock,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { tickClockTool, TickClockInputSchema } from "../clocks/index.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

/**
 * A 3-stage clock already sitting at its final stage, whose final stage
 * sets "a" and removes "b". Positioning at the final stage means the
 * next tick lands in tick_clock's doom branch directly — the advance
 * branch (which already applies both flag lists) never runs for this
 * stage, so the doom branch is the sole applier and the #941 drop of
 * removeFlags is observable.
 */
function makeDoomClock(overrides: Partial<ActiveClock> = {}): ActiveClock {
  return {
    clockId: "c1",
    situationId: "sit-1",
    name: "The Ritual Nears Completion",
    doom: "The ritual completes",
    currentStage: 2,
    startedAt: { day: 1, hour: 8, minute: 0 },
    paused: false,
    playerVisible: false,
    totalStages: 3,
    stages: [
      {
        id: "st-1",
        name: "Preparations",
        description: "Cultists gather",
        trigger: {},
        consequences: {},
        reversible: true,
      },
      {
        id: "st-2",
        name: "Chanting",
        description: "The chanting begins",
        trigger: {},
        consequences: {},
        reversible: true,
      },
      {
        id: "st-3",
        name: "Completion",
        description: "The ritual completes",
        trigger: {},
        consequences: { setFlags: ["a"], removeFlags: ["b"] },
        reversible: false,
      },
    ],
    ...overrides,
  };
}

function makeSession(id: string, opts: Partial<SessionState> = {}): SessionState {
  return {
    metadata: {
      id,
      name: `Test Session ${id}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed: 1, cursor: 0 },
    seq: 0,
    characters: {},
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    ...opts,
  } as SessionState;
}

function makeCtx(session: SessionState) {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);
  const sessionManager = createSessionManagerDouble(sessions);
  const worldPackManager: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
  return { ctx, sessions };
}

describe("tick_clock — doom branch flag consequences (#941)", () => {
  it("applies both setFlags and removeFlags from the final stage on doom", async () => {
    const session = makeSession("s1", {
      flags: ["b"],
      activeClocks: [makeDoomClock()],
    });
    const { ctx, sessions } = makeCtx(session);

    // Tick until the clock reaches doom and is removed.
    let doom = false;
    for (let i = 0; i < 10 && !doom; i++) {
      const result = await tickClockTool.handler(
        TickClockInputSchema.parse({ sessionId: "s1", clockId: "c1" }),
        ctx
      );
      doom = result.clockRemoved === true;
    }
    expect(doom).toBe(true);

    const flags = sessions.get("s1")?.flags ?? [];
    expect(flags).toContain("a");
    expect(flags).not.toContain("b");
  });

  it("reports the removed flags on the doom result (#947)", async () => {
    const session = makeSession("s1", {
      flags: ["b"],
      activeClocks: [makeDoomClock()],
    });
    const { ctx, sessions } = makeCtx(session);

    const result = await tickClockTool.handler(
      TickClockInputSchema.parse({ sessionId: "s1", clockId: "c1" }),
      ctx
    );

    expect(result.clockRemoved).toBe(true);
    expect(result.flagsSet).toEqual(["a"]);
    expect(result.flagsRemoved).toEqual(["b"]);
    expect(sessions.get("s1")?.flags ?? []).not.toContain("b");
  });

  it("reports the removed flags when a non-doom stage advance clears flags", async () => {
    const clock = makeDoomClock({ currentStage: 0 });
    clock.stages[1].consequences = { removeFlags: ["b"] };
    const session = makeSession("s1", { flags: ["b", "keep"], activeClocks: [clock] });
    const { ctx, sessions } = makeCtx(session);

    const result = await tickClockTool.handler(
      TickClockInputSchema.parse({ sessionId: "s1", clockId: "c1" }),
      ctx
    );

    expect(result.clockRemoved).toBeUndefined();
    expect(result.flagsRemoved).toEqual(["b"]);
    expect(sessions.get("s1")?.flags).toEqual(["keep"]);
  });

  it("omits flagsRemoved when the stage removes no flags", async () => {
    const clock = makeDoomClock({ currentStage: 0 });
    const session = makeSession("s1", { flags: ["b"], activeClocks: [clock] });
    const { ctx } = makeCtx(session);

    const result = await tickClockTool.handler(
      TickClockInputSchema.parse({ sessionId: "s1", clockId: "c1" }),
      ctx
    );

    expect(result.flagsRemoved).toBeUndefined();
  });
});
