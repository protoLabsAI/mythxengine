/**
 * Combat tool coverage the hit-path suites leave out (#946):
 *  - `attack` misses on a seeded RNG: no damage, RNG advanced, "missed"
 *  - a natural 1 is a critical miss in the default world
 *  - a condition from `add_combat_condition` shows in `get_combat_state`
 *    and expires once `next_turn` has run out its duration in rounds
 */

import { describe, it, expect, vi } from "vitest";
import {
  createEmptySession,
  type Character,
  type Enemy,
  type OutcomeType,
  type SessionState,
  type ToolContext,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { addCombatConditionTool } from "../combat/add-combat-condition.js";
import { getCombatStateTool } from "../combat/get-combat-state.js";
import { nextTurnTool } from "../combat/next-turn.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function hero(): Character {
  return {
    id: "hero",
    name: "Hero",
    archetypeId: "test",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 12, max: 12 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
  };
}

function goblin(): Enemy {
  return {
    id: "goblin",
    name: "Goblin",
    description: "",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 10, max: 10 },
    conditions: [],
    attacks: [{ name: "Spear", damage: "d6", ability: "STR" }],
    // Only read when the goblin defends; these tests have it attack, so this
    // armour has no effect on its miss rate.
    armor: 5,
    threat: "standard",
  };
}

function setup(seed: number) {
  const session: SessionState = createEmptySession("s1", "Test");
  session.rng = { seed, cursor: 0 };
  session.characters.hero = hero();
  session.enemies.goblin = goblin();
  session.combat = {
    active: true,
    round: 1,
    turnOrder: ["hero", "goblin"],
    currentTurnId: "hero",
    turnIndex: 0,
  };
  const sessions = new Map<string, SessionState>([["s1", session]]);
  const publish = vi.fn();
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks: createWorldPackManagerDouble(),
    getRules: async () => getDefaultRulesContext(),
    eventBus: {
      publish,
      subscribe: vi.fn(() => () => {}),
      psubscribe: vi.fn(() => () => {}),
    },
  };
  return { ctx, publish, saved: () => sessions.get("s1")! };
}

/** The goblin attacks the hero. */
const stab = () =>
  AttackInputSchema.parse({ sessionId: "s1", attackerId: "goblin", defenderId: "hero" });

/** A session seed whose first goblin attack comes out as `outcome`. */
async function seedFor(outcome: OutcomeType): Promise<number> {
  for (let seed = 1; seed <= 2000; seed++) {
    const { ctx } = setup(seed);
    if ((await attackTool.handler(stab(), ctx)).outcome === outcome) return seed;
  }
  throw new Error(`no ${outcome} seed in range`);
}

describe("attack miss path", () => {
  it("a plain miss deals no damage, advances the RNG and says 'missed'", async () => {
    const seed = await seedFor("failure");
    const { ctx, publish, saved } = setup(seed);
    const before = structuredClone(saved().rng);

    const envelope = await attackTool.handler(stab(), ctx);

    expect(envelope.outcome).toBe("failure");
    expect(envelope.result.hit).toBe(false);
    expect(envelope.result.critical).toBeUndefined();
    expect(envelope.result.damage).toBeUndefined();
    expect(envelope.state_delta.rng_advanced).toBe(true);
    expect(envelope.state_delta.hp_delta).toBe(0);
    expect(envelope.state_delta.defender_defeated).toBe(false);
    expect(envelope.summary).toMatch(/\bmissed\b/);
    expect(envelope.summary).not.toMatch(/critically/);

    const after = saved();
    expect(after.characters.hero.hp).toEqual({ current: 12, max: 12 });
    expect(after.rng).not.toEqual(before);
    expect(after.rng.seed).toBe(before.seed);
    const damageEvents = publish.mock.calls
      .map(([, event]) => event)
      .filter((event) => event.type === "DAMAGE_DEALT");
    expect(damageEvents).toEqual([]);
  });

  it("is deterministic: the same seed misses the same way", async () => {
    const seed = await seedFor("failure");
    const a = await attackTool.handler(stab(), setup(seed).ctx);
    const b = await attackTool.handler(stab(), setup(seed).ctx);
    expect(b.result.roll).toEqual(a.result.roll);
    expect(b.outcome).toBe(a.outcome);
  });

  it("a natural 1 is a critical miss that deals no damage", async () => {
    const seed = await seedFor("critical_failure");
    const { ctx, saved } = setup(seed);
    const before = structuredClone(saved().rng);

    const envelope = await attackTool.handler(stab(), ctx);

    expect(envelope.outcome).toBe("critical_failure");
    expect(envelope.result.hit).toBe(false);
    expect(envelope.result.critical).toBe("miss");
    expect(envelope.result.roll.natural).toBe(1);
    expect(envelope.state_delta.rng_advanced).toBe(true);
    expect(envelope.state_delta.hp_delta).toBe(0);
    expect(envelope.summary).toMatch(/\bcritically missed\b/);
    expect(saved().characters.hero.hp.current).toBe(12);
    expect(saved().rng).not.toEqual(before);
  });
});

describe("combat condition lifecycle", () => {
  it("shows a 2-round condition in combat state and drops it after two rounds", async () => {
    const { ctx, saved } = setup(1);

    await addCombatConditionTool.handler(
      {
        sessionId: "s1",
        targetId: "goblin",
        condition: {
          id: "dazed",
          name: "Dazed",
          description: "Reeling",
          duration: 2,
          effects: [{ type: "GRANT_DISADVANTAGE", scope: "attacks" }],
        },
      },
      ctx
    );

    const conditionsOf = async (id: string) =>
      (await getCombatStateTool.handler({ sessionId: "s1" }, ctx)).combatants?.find(
        (c) => c.id === id
      )?.conditions;

    expect(await conditionsOf("goblin")).toEqual(["Dazed"]);
    expect(await conditionsOf("hero")).toEqual([]);

    // Round 1 -> 2: hero -> goblin, goblin -> hero (new round ticks durations)
    await nextTurnTool.handler({ sessionId: "s1" }, ctx);
    expect(await conditionsOf("goblin")).toEqual(["Dazed"]);
    const roundTwo = await nextTurnTool.handler({ sessionId: "s1" }, ctx);
    expect(roundTwo.round).toBe(2);
    expect(await conditionsOf("goblin")).toEqual(["Dazed"]);
    expect(saved().enemies.goblin.conditions[0].duration).toBe(1);

    // Round 2 -> 3: the last round of its duration runs out
    await nextTurnTool.handler({ sessionId: "s1" }, ctx);
    expect(await conditionsOf("goblin")).toEqual(["Dazed"]);
    const roundThree = await nextTurnTool.handler({ sessionId: "s1" }, ctx);
    expect(roundThree.round).toBe(3);
    expect(await conditionsOf("goblin")).toEqual([]);
    expect(saved().enemies.goblin.conditions).toEqual([]);
  });

  it("keeps permanent conditions through round changes", async () => {
    const { ctx } = setup(1);
    await addCombatConditionTool.handler(
      {
        sessionId: "s1",
        targetId: "hero",
        condition: { id: "cursed", name: "Cursed", description: "", duration: "permanent" },
      },
      ctx
    );
    for (let i = 0; i < 6; i++) await nextTurnTool.handler({ sessionId: "s1" }, ctx);

    const state = await getCombatStateTool.handler({ sessionId: "s1" }, ctx);
    expect(state.round).toBe(4);
    expect(state.combatants?.find((c) => c.id === "hero")?.conditions).toEqual(["Cursed"]);
  });
});
