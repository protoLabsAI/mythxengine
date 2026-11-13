/**
 * Transport-neutral recovery hints (#929 follow-up, part 2).
 *
 * The frame GM sees only a per-phase hot set of tools; MCP clients see the
 * full registry. The handlers in packages/tools serve both, so a hint that
 * names a next step must work on both transports. #929 rewrote several hints
 * for the frame hot set only, dropping the MCP agent's working next step.
 * These assertions pin the restored dual-transport wording: each hint names
 * the MCP recovery tool (out of the gameplay hot set, reachable only on the
 * full registry) AND a fallback the frame GM can take.
 *
 * The named-exemption bookkeeping for those MCP-only tool names lives in
 * apps/web/src/lib/__tests__/gm-text-tool-agreement.test.ts.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ActiveClock,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { tickClockTool, TickClockInputSchema } from "../clocks/index.js";
import { RollTestInputSchema } from "../dice/roll-test.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function makeSession(id: string, opts: Partial<SessionState> = {}): SessionState {
  return {
    metadata: { id, name: `Test Session ${id}`, createdAt: "", updatedAt: "" },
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

function makePausedClock(): ActiveClock {
  return {
    clockId: "c1",
    situationId: "sit-1",
    name: "The Tide Turns",
    doom: "The wharf floods",
    currentStage: 0,
    startedAt: { day: 1, hour: 8, minute: 0 },
    paused: true,
    playerVisible: true,
    totalStages: 3,
    stages: [
      { id: "st-1", name: "Rising", description: "", trigger: {}, consequences: {}, reversible: true },
      { id: "st-2", name: "Cresting", description: "", trigger: {}, consequences: {}, reversible: true },
      { id: "st-3", name: "Flood", description: "", trigger: {}, consequences: {}, reversible: false },
    ],
  };
}

function makeCtx(session: SessionState): ToolContext {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  return {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  } as unknown as ToolContext;
}

/** The gate always runs; a non-null reason is only present on a denial. */
async function denialReason(session: SessionState, clockId: string): Promise<string> {
  const ctx = makeCtx(session);
  const result = await tickClockTool.gate!(
    TickClockInputSchema.parse({ sessionId: session.metadata.id, clockId }),
    ctx
  );
  expect(result.allow).toBe(false);
  return result.allow === false ? result.reason : "";
}

describe("tick_clock gate reasons name a next step for both transports (#929 follow-up)", () => {
  it("no-active-clocks reason names start_situation_clock AND a narration fallback", async () => {
    const reason = await denialReason(makeSession("s1"), "c1");
    // MCP client with the full registry.
    expect(reason).toContain("start_situation_clock");
    // Frame GM, which never offers start_situation_clock.
    expect(reason).toMatch(/narration/);
  });

  it("paused-clock reason names resume_clock AND a narration fallback", async () => {
    const reason = await denialReason(makeSession("s1", { activeClocks: [makePausedClock()] }), "c1");
    // MCP client with the full registry.
    expect(reason).toContain("resume_clock");
    // Frame GM, which never offers resume_clock.
    expect(reason).toMatch(/narration/);
  });
});

describe("roll_test difficulty description names a next step for both transports (#929 follow-up)", () => {
  it("tunes the nearest level for an in-between DC, and names roll_custom_test only for world-pack tests by testId", () => {
    const description = RollTestInputSchema.shape.difficulty.description ?? "";
    // Both transports: roll_custom_test takes no DC, so an in-between DC is the nearest level plus modifiers.
    expect(description).toMatch(/nearest difficulty level and tune it with modifiers/);
    // roll_custom_test is offered only for world-pack-defined tests, addressed by testId.
    expect(description).toMatch(/world pack defines[^.]*roll_custom_test with its testId/);
    // Never as a route to an exact DC: RollCustomTestInputSchema has no DC field.
    expect(description).not.toMatch(/exact custom DC/i);
    expect(description).not.toMatch(/DC[^.]*roll_custom_test/);
  });
});
