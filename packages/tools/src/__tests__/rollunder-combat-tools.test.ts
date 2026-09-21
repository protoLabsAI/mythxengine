/**
 * The combat tools in a roll-under world (#788).
 *
 * The engine decides how an attack rolls; these are the seams that carry
 * it: the envelope reports the check, a failed attack adds stress where
 * stress is a penalty, and turn order comes from the initiative model.
 */

import { describe, it, expect, vi } from "vitest";
import type { IEventBus, IWorldPackManager, SessionState, ToolContext } from "@mythxengine/types";
import { createRulesContext, type RulesContext } from "@mythxengine/engine";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { rollInitiativeTool } from "../combat/roll-initiative.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

const ABILITIES = [
  { id: "COMBAT", name: "Combat", description: "", minValue: 0, maxValue: 99, defaultValue: 35 },
  { id: "SPEED", name: "Speed", description: "", minValue: 0, maxValue: 99, defaultValue: 30 },
];

/** A d100 roll-under world whose attacks and initiative are checks. */
const horror = (stress: "currency" | "penalty" = "penalty") =>
  createRulesContext({
    abilities: { replace: ABILITIES },
    mechanics: {
      rollUnder: { enabled: true, dice: "d100" },
      combat: { attack: "check", defense: "none", initiative: "check", initiativeAbility: "SPEED" },
      // A band closes by *equalling* the one above it — see the note in
      // the engine's rollunder-combat fixture (#790)
      outcomeThresholds: { criticalSuccess: 100, success: 0, partial: 0 },
      stressConfig: { model: stress, startingStress: 2, startingMinimum: 2, maxStress: 20 },
      fitd: { stressSpends: false },
    },
  });

function setup(rules: RulesContext, seed = 1) {
  const pc = {
    id: "pc",
    name: "Vasquez",
    archetypeId: "test",
    abilities: { COMBAT: 35, SPEED: 40 },
    hp: { current: 10, max: 10 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    equipment: { weapons: ["Pistol (d10)"], armor: null, gear: [] },
    stress: { current: 2, max: 20, minimum: 2 },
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
        abilities: { COMBAT: 40, SPEED: 20 },
        hp: { current: 30, max: 30 },
        conditions: [],
        attacks: [{ name: "Claw", damage: "d6", ability: "COMBAT" }],
        armor: 0,
        threat: "standard",
      },
    },
    combat: {
      active: true,
      round: 1,
      turnOrder: ["pc", "thing"],
      turnIndex: 0,
      currentTurnId: "pc",
      combatants: [
        { id: "pc", name: "Vasquez", isEnemy: false, hp: 10, maxHp: 10, initiative: 0 },
        { id: "thing", name: "The Thing", isEnemy: true, hp: 30, maxHp: 30, initiative: 0 },
      ],
    },
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
  } as unknown as SessionState;

  const sessions = new Map<string, SessionState>([["s1", session]]);
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => rules),
    eventBus,
    loadedSkills: new Set(["combat-runner"]),
  } as unknown as ToolContext;
  return { ctx, saved: () => sessions.get("s1")! };
}

const swing = AttackInputSchema.parse({ sessionId: "s1", attackerId: "pc", defenderId: "thing" });

describe("attack as a check", () => {
  it("reports the target and margin the check used", async () => {
    const { ctx } = setup(horror());
    const envelope = await attackTool.handler(swing, ctx);

    expect(envelope.result.target).toBe(35);
    expect(envelope.result.margin).toBe(35 - envelope.result.roll.natural);
    expect(envelope.result.hit).toBe(envelope.result.roll.natural <= 35);
  });

  it("adds stress on a failed attack, where stress is a penalty", async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { ctx, saved } = setup(horror(), seed);
      const envelope = await attackTool.handler(swing, ctx);
      if (envelope.outcome !== "failure" && envelope.outcome !== "critical_failure") continue;

      expect(envelope.state_delta.stress_gained?.current).toBe(3);
      expect(saved().characters.pc.stress?.current).toBe(3);
      expect(envelope.summary).toMatch(/\+1 stress/);
      return;
    }
    throw new Error("no failing attack in range");
  });

  it("adds none where stress is a currency", async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { ctx } = setup(horror("currency"), seed);
      const envelope = await attackTool.handler(swing, ctx);
      if (envelope.outcome !== "failure" && envelope.outcome !== "critical_failure") continue;
      expect(envelope.state_delta.stress_gained).toBeUndefined();
      return;
    }
    throw new Error("no failing attack in range");
  });
});

describe("roll_initiative with the check model", () => {
  it("orders the turn by the checks, with the enemies between", async () => {
    const { ctx, saved } = setup(horror(), 4);
    const result = await rollInitiativeTool.handler({ sessionId: "s1" }, ctx);

    const order = saved().combat!.turnOrder;
    expect(order).toHaveLength(2);
    expect(order).toContain("pc");
    expect(order).toContain("thing");
    // SPEED 40 on a d100: the character is before the enemy on a pass and
    // after it on a fail, never elsewhere
    const pcFirst = order[0] === "pc";
    const rolled = result.turnOrder.find((t) => t.id === "pc")!.roll;
    expect(pcFirst).toBe(rolled <= 40);
  });
});
