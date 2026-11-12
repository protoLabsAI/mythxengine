/**
 * A roll the world's always-fail band forced to fail can't be pushed into
 * a success (#782): its margin may be positive, and a push re-derives the
 * outcome from the margin alone.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext, type RulesContext } from "@mythxengine/engine";
import { rollTestTool, RollTestInputSchema } from "../dice/roll-test.js";
import { pushRollTool, PushRollInputSchema } from "../stress/push-roll.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

const d100 = (): RulesContext =>
  createRulesContext({
    mechanics: {
      rollUnder: { enabled: true, dice: "d100", zeroBased: true },
      criticals: { successOn: [0], failureOn: [99], alwaysFail: [[90, 99]], doubles: true },
      outcomeThresholds: { criticalSuccess: 1000, success: 1, partial: 1 },
    },
  });

function setup(seed: number) {
  const pc = {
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
  } as Character;
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { pc },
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
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(new Map([["s1", session]])),
    worldPacks,
    getRules: vi.fn(async () => d100()),
    eventBus,
  };
  return ctx;
}

// A target of 99: only the band (and 99 itself) can fail
const test = (amount: number) =>
  RollTestInputSchema.parse({
    sessionId: "s1",
    characterId: "pc",
    ability: "STR",
    modifiers: [{ source: "test", amount }],
  });

describe("push offers in a world with an always-fail band", () => {
  it("offers no push on a roll the band failed, and still offers one on a plain failure", async () => {
    let banded = false;
    let plain = false;
    for (let seed = 1; seed <= 600 && !(banded && plain); seed++) {
      const high = await rollTestTool.handler(test(99), setup(seed));
      const natural = high.result.roll.natural;
      if (natural >= 90 && natural <= 98) {
        expect(high.outcome).toBe("failure");
        expect(high.result.margin).toBeGreaterThan(0);
        expect(high.state_delta.push_available).toBe(false);
        banded = true;
      }
      // A target of 20: an ordinary roll over it just fails
      const low = await rollTestTool.handler(test(20), setup(seed));
      const n = low.result.roll.natural;
      if (low.outcome === "failure" && n < 90 && n % 11 !== 0) {
        expect(low.state_delta.push_available).toBe(true);
        plain = true;
      }
    }
    expect(banded && plain).toBe(true);
  });
});

describe("push_roll with the original die", () => {
  it("refuses a roll the band failed before spending stress", async () => {
    const ctx = setup(1);
    await expect(
      pushRollTool.handler(
        PushRollInputSchema.parse({
          sessionId: "s1",
          characterId: "pc",
          originalRoll: 92,
          originalMargin: 7,
          originalNatural: 92,
        }),
        ctx
      )
    ).rejects.toThrow(/always fails in this world/);
    const session = await ctx.sessions.get("s1");
    expect(session?.characters.pc.stress).toBeUndefined();
  });

  it("classifies an ordinary pushed roll by the world's rules", async () => {
    const envelope = await pushRollTool.handler(
      PushRollInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        originalRoll: 42,
        originalMargin: -2,
        originalNatural: 42,
      }),
      setup(1)
    );
    expect(envelope.result.previousOutcome).toBe("failure");
  });

  it("moves a roll-under total toward the target, like the margin (#802)", async () => {
    const envelope = await pushRollTool.handler(
      PushRollInputSchema.parse({
        sessionId: "s1",
        characterId: "pc",
        originalRoll: 42,
        originalMargin: -2,
        originalNatural: 42,
      }),
      setup(1)
    );
    const { bonus, newTotal, newMargin } = envelope.result;
    expect(bonus).toBeGreaterThan(0);
    expect(newTotal).toBe(42 - bonus);
    expect(newMargin).toBe(-2 + bonus);
  });
});
