/**
 * STRESS_CHANGED events carry the chat-turn id (#944): the gameplay-events
 * sink groups an event under its turn by `event.meta.causedBy`, so a stress
 * change from adjust_stress, a failed roll_test, push_roll, flashback,
 * recover_stress or resist_consequence must carry `ctx.currentTurnId` like
 * the sibling events do.
 */

import { describe, it, expect, vi } from "vitest";
import type { BusEvent, Character, IEventBus, SessionState, ToolContext } from "@mythxengine/types";
import { createRulesContext, type RulesContext } from "@mythxengine/engine";
import { adjustStressTool, AdjustStressInputSchema } from "../stress/adjust-stress.js";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import { pushRollTool, PushRollInputSchema } from "../stress/push-roll.js";
import { flashbackTool, FlashbackInputSchema } from "../stress/flashback.js";
import { recoverStressTool, RecoverStressInputSchema } from "../stress/recover-stress.js";
import {
  resistConsequenceTool,
  ResistConsequenceInputSchema,
} from "../stress/resist-consequence.js";
import { EventTypes } from "../events/index.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

const TURN_ID = "turn-944";

/** A penalty-model world, so a failed roll_test adds stress. */
const rules: RulesContext = createRulesContext({
  mechanics: {
    stressConfig: { model: "penalty", startingStress: 2, startingMinimum: 2, maxStress: 20 },
  },
});

function pc(): Character {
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
    stress: { current: 5, max: 20, minimum: 2 },
  };
}

/** The default (spend) stress model, so push_roll, flashback and resist_consequence are allowed. */
const spendRules: RulesContext = createRulesContext({});

function setup(
  seed = 1,
  { inTurn = true, rulesCtx = rules }: { inTurn?: boolean; rulesCtx?: RulesContext } = {}
) {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { pc: pc() },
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
  const published: BusEvent[] = [];
  const eventBus: IEventBus = {
    publish: vi.fn((_channel: string, event: BusEvent) => {
      published.push(event);
    }),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks: createWorldPackManagerDouble(),
    getRules: vi.fn(async () => rulesCtx),
    eventBus,
    ...(inTurn ? { currentTurnId: TURN_ID } : {}),
  };
  const stressEvents = () => published.filter((e) => e.type === EventTypes.STRESS_CHANGED);
  return { ctx, stressEvents };
}

describe("STRESS_CHANGED causedBy", () => {
  it("adjust_stress tags its event with ctx.currentTurnId", async () => {
    const { ctx, stressEvents } = setup();
    await adjustStressTool.handler(
      AdjustStressInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        amount: 2,
        reason: "a horror glimpsed",
      }),
      ctx
    );

    const events = stressEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta?.causedBy).toBe(TURN_ID);
  });

  it("adjust_stress outside a turn leaves meta unset", async () => {
    const { ctx, stressEvents } = setup(1, { inTurn: false });
    await adjustStressTool.handler(
      AdjustStressInputSchema.parse({ sessionId: "s1", characterId: "pc", amount: 1, reason: "x" }),
      ctx
    );

    const events = stressEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta).toBeUndefined();
  });

  it("a failed roll_test tags its stress event with ctx.currentTurnId", async () => {
    const input = RollTestInputSchema.parse({
      sessionId: "s1",
      characterId: "pc",
      ability: "WIT",
      modifiers: [{ source: "test", amount: -30 }],
    });
    for (let seed = 1; seed <= 60; seed++) {
      const { ctx, stressEvents } = setup(seed);
      const envelope = await rollTestTool.handler(input, ctx);
      if (!envelope.state_delta.stress_gained) continue;

      const events = stressEvents();
      expect(events).toHaveLength(1);
      expect(events[0].meta?.causedBy).toBe(TURN_ID);
      return;
    }
    throw new Error("no failing seed in range");
  });

  it("push_roll tags its stress event with ctx.currentTurnId", async () => {
    const { ctx, stressEvents } = setup(1, { rulesCtx: spendRules });
    await pushRollTool.handler(
      PushRollInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        originalRoll: 9,
        originalMargin: -2,
      }),
      ctx
    );

    const events = stressEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta?.causedBy).toBe(TURN_ID);
  });

  it("flashback tags its stress event with ctx.currentTurnId", async () => {
    const { ctx, stressEvents } = setup(1, { rulesCtx: spendRules });
    await flashbackTool.handler(
      FlashbackInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        description: "bribed the dock guard last night",
      }),
      ctx
    );

    const events = stressEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta?.causedBy).toBe(TURN_ID);
  });

  it("recover_stress tags its stress event with ctx.currentTurnId", async () => {
    const { ctx, stressEvents } = setup(1, { rulesCtx: spendRules });
    await recoverStressTool.handler(
      RecoverStressInputSchema.parse({ sessionId: "s1", characterId: "pc", restType: "short" }),
      ctx
    );

    const events = stressEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta?.causedBy).toBe(TURN_ID);
  });

  it("resist_consequence tags its stress event with ctx.currentTurnId", async () => {
    const { ctx, stressEvents } = setup(1, { rulesCtx: spendRules });
    await resistConsequenceTool.handler(
      ResistConsequenceInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        severity: "minor",
        resistAbility: "WIT",
      }),
      ctx
    );

    const events = stressEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta?.causedBy).toBe(TURN_ID);
  });
});
