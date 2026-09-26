#!/usr/bin/env tsx
/**
 * Engine stress harness — direct tools-layer fuzzer, no LLM in the loop.
 *
 * Hammers `attackTool` / `rollTestTool` (and friends, as added) with
 * thousands of randomly-generated valid inputs and asserts that envelope
 * shape + cross-call invariants hold. Catches engine correctness bugs
 * cheaply: no token spend, deterministic with `--seed`, and runs fast
 * enough to drop into CI.
 *
 * Same direct-handler call pattern as
 * `packages/tools/src/__tests__/combat-envelope-multi-enemy.test.ts`,
 * scaled wide and randomized. The vitest test pins specific behaviours;
 * this harness fuzzes around those pins to find what we forgot to pin.
 *
 * ─── Usage ─────────────────────────────────────────────────────────
 *
 *   pnpm tsx scripts/engine-stress.ts [--iterations N] [--seed S]
 *                                     [--tool attack|roll_test|push_roll|resist_consequence|advance_time|tick_clock]
 *
 *   --iterations N    Iterations per stressor, 1..1000000. Default 1000.
 *   --seed S          Integer Mulberry32 seed for the input generator. Same
 *                     seed → same fuzz sequence. Default: 42.
 *   --tool <name>     Run only the named stressor. Default: all.
 *   --verbose         Print every failure detail. Default: print first
 *                     5 failures per stressor + counts.
 *
 * ─── Exit codes ────────────────────────────────────────────────────
 *
 *   0  every selected stressor ran all N iterations and passed
 *   1  one or more stressors had failures (CI gate)
 *   2  invalid or unknown options, a crash, or executed work that does
 *      not match the request (zero work is never a pass)
 *
 * ─── What this exercises ───────────────────────────────────────────
 *
 * Tool HANDLERS only, called directly against a snapshot-cloning
 * in-memory store (`makeStore`): no MCP adapter, input guard, frame
 * executor, HTTP route, or browser. Invariants read the persisted
 * snapshot, so a mutation a handler forgot to save is a failure.
 */

import {
  attackTool,
  AttackInputSchema,
  type AttackEnvelope,
  rollTestTool,
  RollTestInputSchema,
  type RollTestEnvelope,
  pushRollTool,
  PushRollInputSchema,
  type PushRollEnvelope,
  resistConsequenceTool,
  ResistConsequenceInputSchema,
  type ResistConsequenceEnvelope,
  advanceTimeTool,
  AdvanceTimeInputSchema,
  type AdvanceTimeOutput,
  tickClockTool,
  TickClockInputSchema,
  type TickClockOutput,
} from "@mythxengine/tools";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getDefaultRulesContext } from "@mythxengine/engine";
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  SessionState,
  Character,
  Enemy,
} from "@mythxengine/types";

// ─── Tiny seeded RNG (Mulberry32) — same algorithm the engine uses ───

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

// ─── Session + context factories — borrowed from the multi-enemy unit test

function makeHero(): Character {
  return {
    id: "hero",
    name: "Hero",
    archetypeId: "warrior",
    hp: { current: 12, max: 12 },
    abilities: { STR: 3, AGI: 2, WIT: 1, CON: 2 },
    skills: [
      { id: "combat", name: "Combat", ability: "STR", bonus: 2, description: "Fighting" },
      { id: "stealth", name: "Stealth", ability: "AGI", bonus: 2, description: "Sneaking" },
      { id: "lore", name: "Lore", ability: "WIT", bonus: 1, description: "Knowledge" },
    ],
    specialAbilities: [],
    equipment: { weapons: ["Sword"], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "Stress test",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    stress: { current: 0, max: 9 },
  };
}

function makeEnemy(id: string, name: string, hp: number): Enemy {
  return {
    id,
    name,
    description: `${name} — stress fixture`,
    hp: { current: hp, max: hp },
    armor: 0,
    abilities: { STR: 1, AGI: 0, WIT: 0, CON: 1 },
    attacks: [{ name: "Bite", damage: "d4", ability: "STR" }],
    conditions: [],
    threat: "standard",
  } as unknown as Enemy;
}

function makeSession(seed: number): SessionState {
  return {
    metadata: {
      id: `stress-${seed}`,
      name: "Stress",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { hero: makeHero() },
    npcs: {},
    enemies: {
      goblin: makeEnemy("goblin", "Goblin", 6),
      ogre: makeEnemy("ogre", "Ogre", 14),
      drake: makeEnemy("drake", "Drake", 22),
    },
    combat: {
      active: true,
      round: 1,
      turnOrder: ["hero", "goblin", "ogre", "drake"],
      currentTurnId: "hero",
      turnIndex: 0,
    },
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    players: {
      p1: { id: "p1", name: "Tester", controlType: "human", characterId: "hero" },
    } as unknown as SessionState["players"],
  };
}

/**
 * A snapshot-cloning session store. Handlers only ever see a copy of
 * the stored state and only a `save` changes it, so an invariant that
 * reads `store.read()` after the call checks what was persisted, not
 * what the handler happened to mutate in memory.
 *
 * The fixture object stays live until the first `get`, so a stressor
 * can adjust it (stress, clocks, deadlines) after building the store.
 */
interface SnapshotStore {
  ctx: ToolContext;
  /** A fresh copy of the currently persisted session. */
  read: () => SessionState;
}

export function makeStore(session: SessionState): SnapshotStore {
  const id = session.metadata.id;
  const sessions = new Map<string, SessionState>([[id, session]]);
  const copy = (state: SessionState): SessionState => structuredClone(state);
  const sessionManager: ISessionManager = {
    get: async (key) => {
      const state = sessions.get(key);
      return state ? copy(state) : null;
    },
    getOrCreate: async (key) => {
      const state = sessions.get(key);
      if (!state) throw new Error(`stress store has no session ${key}`);
      return copy(state);
    },
    create: async (state) => {
      if (sessions.has(state.metadata.id)) {
        throw new Error(`stress store already has session ${state.metadata.id}`);
      }
      sessions.set(state.metadata.id, copy(state));
    },
    save: async (state) => {
      sessions.set(state.metadata.id, copy(state));
    },
    mutate: async (key, change) => {
      const current = sessions.get(key);
      if (!current) return null;
      const draft = copy(current);
      const next = (await change(draft)) ?? draft;
      sessions.set(key, copy(next));
      return copy(next);
    },
    delete: async () => {},
    list: async () => Array.from(sessions.keys()),
    invalidate: () => {},
    // Every get hands out a copy, so there is no shared snapshot to revoke
    discard: () => {},
  };
  // No stressor touches world packs; a write here is a harness bug, so it throws.
  const noPackWrites = (): never => {
    throw new Error("engine stress store holds no world packs");
  };
  const worldPackManager: IWorldPackManager = {
    get: async () => null,
    save: async () => noPackWrites(),
    create: async () => noPackWrites(),
    replaceIfUnchanged: async () => noPackWrites(),
    delete: async () => {},
    list: async () => [],
  };
  const eventBus: IEventBus = {
    publish: () => {},
    subscribe: () => () => {},
    psubscribe: () => () => {},
  };
  return {
    ctx: {
      sessions: sessionManager,
      worldPacks: worldPackManager,
      getRules: async () => getDefaultRulesContext(),
      eventBus,
    },
    read: () => copy(sessions.get(id)!),
  };
}

// ─── Failure record ────────────────────────────────────────────────

export interface Failure {
  stressor: string;
  iteration: number;
  seed: number;
  reason: string;
  input?: unknown;
  output?: unknown;
}

const VALID_OUTCOMES = new Set([
  "critical_success",
  "success",
  "partial",
  "failure",
  "critical_failure",
]);

// ─── Stressor: attackTool ──────────────────────────────────────────

async function stressAttack(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<number> {
  let executed = 0;
  const positions = ["controlled", "risky", "desperate"] as const;
  const effects = ["limited", "standard", "great"] as const;
  const enemyIds = ["goblin", "ogre", "drake"] as const;

  for (let i = 0; i < iterations; i++) {
    executed++;
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const store = makeStore(session);
    const ctx = store.ctx;

    const defenderId = pick(rng, enemyIds);
    const defenderHpBefore = session.enemies[defenderId].hp.current;
    const rngCursorBefore = session.rng.cursor;

    const input = AttackInputSchema.parse({
      sessionId: session.metadata.id,
      attackerId: "hero",
      defenderId,
      weaponIndex: 0,
      position: pick(rng, positions),
      effectLevel: pick(rng, effects),
    });

    let env: AttackEnvelope;
    try {
      env = (await attackTool.handler(input, ctx)) as AttackEnvelope;
    } catch (err) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `handler threw: ${err instanceof Error ? err.message : String(err)}`,
        input,
      });
      continue;
    }

    const saved = store.read();

    // Envelope shape
    if (env.status !== "ok") {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `status !== "ok" (got ${env.status})`,
        input,
        output: env,
      });
      continue;
    }
    if (!VALID_OUTCOMES.has(env.outcome)) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `invalid outcome: ${env.outcome}`,
        input,
        output: env,
      });
      continue;
    }
    if (typeof env.summary !== "string" || env.summary.length === 0) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: "summary missing or empty",
        input,
        output: env,
      });
      continue;
    }

    // hp_delta matches actual HP drop (this is the bug class fixed in #470)
    const defenderHpAfter = saved.enemies[defenderId].hp.current;
    const expectedDelta = -(defenderHpBefore - defenderHpAfter);
    if (env.state_delta.hp_delta !== expectedDelta) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `hp_delta=${env.state_delta.hp_delta} but defender lost ${defenderHpBefore - defenderHpAfter} (${defenderHpBefore}→${defenderHpAfter})`,
        input,
        output: env,
      });
      continue;
    }

    // HP can't go below 0
    if (defenderHpAfter < 0) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `defender HP went negative: ${defenderHpAfter}`,
        input,
        output: env,
      });
      continue;
    }

    // defender_defeated iff defender at 0 HP
    const isDefeated = defenderHpAfter === 0;
    if (env.state_delta.defender_defeated !== isDefeated) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `defender_defeated=${env.state_delta.defender_defeated} but defender HP=${defenderHpAfter}`,
        input,
        output: env,
      });
      continue;
    }

    // RNG must advance
    if (saved.rng.cursor === rngCursorBefore) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `RNG cursor did not advance (still ${rngCursorBefore})`,
        input,
        output: env,
      });
      continue;
    }
    if (env.state_delta.rng_advanced !== true) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: "state_delta.rng_advanced not true",
        input,
        output: env,
      });
      continue;
    }

    // GM moves only on partial / failure / critical_failure
    const isMissOrGraze =
      env.outcome === "partial" || env.outcome === "failure" || env.outcome === "critical_failure";
    if (!isMissOrGraze && env.suggested_next.gm_moves !== undefined) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `gm_moves populated on success outcome (${env.outcome})`,
        input,
        output: env,
      });
      continue;
    }

    // Effect level echoed back
    if (env.result.effectLevel !== input.effectLevel) {
      recordFailure({
        stressor: "attack",
        iteration: i,
        seed: iterSeed,
        reason: `effectLevel echoed wrong: input=${input.effectLevel}, output=${env.result.effectLevel}`,
        input,
        output: env,
      });
      continue;
    }
  }
  return executed;
}

// ─── Stressor: rollTestTool ────────────────────────────────────────

async function stressRollTest(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<number> {
  let executed = 0;
  const positions = ["controlled", "risky", "desperate"] as const;
  const effects = ["limited", "standard", "great"] as const;
  const difficulties = ["easy", "standard", "hard", "extreme"] as const;
  const skills = ["combat", "stealth", "lore"] as const;
  const abilities = ["STR", "AGI", "WIT", "CON"] as const;

  for (let i = 0; i < iterations; i++) {
    executed++;
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const store = makeStore(session);
    const ctx = store.ctx;

    const useSkill = rng() < 0.5;
    const baseInput: Record<string, unknown> = {
      sessionId: session.metadata.id,
      characterId: "hero",
      difficulty: pick(rng, difficulties),
      position: pick(rng, positions),
      effectLevel: pick(rng, effects),
    };
    if (useSkill) {
      baseInput.skill = pick(rng, skills);
    } else {
      baseInput.ability = pick(rng, abilities);
    }

    const input = RollTestInputSchema.parse(baseInput);
    const rngCursorBefore = session.rng.cursor;

    let env: RollTestEnvelope;
    try {
      env = (await rollTestTool.handler(input, ctx)) as RollTestEnvelope;
    } catch (err) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `handler threw: ${err instanceof Error ? err.message : String(err)}`,
        input,
      });
      continue;
    }

    const saved = store.read();

    if (env.status !== "ok") {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `status !== "ok" (got ${env.status})`,
        input,
        output: env,
      });
      continue;
    }
    if (!VALID_OUTCOMES.has(env.outcome)) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `invalid outcome: ${env.outcome}`,
        input,
        output: env,
      });
      continue;
    }
    if (typeof env.summary !== "string" || env.summary.length === 0) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: "summary missing or empty",
        input,
        output: env,
      });
      continue;
    }

    // Roll natural must be in dice range
    const natural = env.result.roll.natural;
    if (natural < 1 || natural > 20) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `roll.natural out of range: ${natural}`,
        input,
        output: env,
      });
      continue;
    }

    // RNG must advance
    if (saved.rng.cursor === rngCursorBefore) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `RNG cursor did not advance (still ${rngCursorBefore})`,
        input,
        output: env,
      });
      continue;
    }
    if (env.state_delta.rng_advanced !== true) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: "state_delta.rng_advanced not true",
        input,
        output: env,
      });
      continue;
    }

    // GM moves only on partial / failure / critical_failure
    const isMissOrGraze =
      env.outcome === "partial" || env.outcome === "failure" || env.outcome === "critical_failure";
    if (!isMissOrGraze && env.suggested_next.gm_moves !== undefined) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `gm_moves populated on success outcome (${env.outcome})`,
        input,
        output: env,
      });
      continue;
    }

    // Effect level echoed back
    if (env.result.effectLevel !== input.effectLevel) {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `effectLevel echoed wrong: input=${input.effectLevel}, output=${env.result.effectLevel}`,
        input,
        output: env,
      });
      continue;
    }

    // push_available is only meaningful on partial/failure
    const pushAvailable = env.state_delta.push_available;
    if (typeof pushAvailable !== "boolean") {
      recordFailure({
        stressor: "roll_test",
        iteration: i,
        seed: iterSeed,
        reason: `push_available not a boolean (${typeof pushAvailable})`,
        input,
        output: env,
      });
      continue;
    }
  }
  return executed;
}

// ─── Stressor: pushRollTool ────────────────────────────────────────

async function stressPushRoll(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<number> {
  let executed = 0;
  for (let i = 0; i < iterations; i++) {
    executed++;
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const store = makeStore(session);
    const ctx = store.ctx;

    // Seed stress randomly so we hit both the "pushed" branch (current+2 ≤ max)
    // and the "trauma_gained" branch (current+2 > max). Hero starts at 0/9
    // — bump current to 0..9 so cost=2 lands across the threshold uniformly.
    const startStress = Math.floor(rng() * 10);
    session.characters.hero.stress = { current: startStress, max: 9 };
    const stressMaxBefore = session.characters.hero.stress.max;
    const traumaCountBefore = session.characters.hero.trauma?.length ?? 0;
    const rngCursorBefore = session.rng.cursor;

    // Simulated failed/partial roll context. originalRoll/Margin are
    // pure passthrough plumbing — engine just adds the bonus.
    const originalRoll = 1 + Math.floor(rng() * 30);
    const originalMargin = -10 + Math.floor(rng() * 16);

    const input = PushRollInputSchema.parse({
      sessionId: session.metadata.id,
      characterId: "hero",
      originalRoll,
      originalMargin,
    });

    let env: PushRollEnvelope;
    try {
      env = (await pushRollTool.handler(input, ctx)) as PushRollEnvelope;
    } catch (err) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `handler threw: ${err instanceof Error ? err.message : String(err)}`,
        input,
      });
      continue;
    }

    const saved = store.read();

    // Envelope shape
    if (env.status !== "ok") {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `status !== "ok" (${env.status})`,
        input,
        output: env,
      });
      continue;
    }
    if (env.outcome !== "pushed" && env.outcome !== "trauma_gained") {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `unexpected outcome: ${env.outcome}`,
        input,
        output: env,
      });
      continue;
    }
    if (typeof env.summary !== "string" || env.summary.length === 0) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: "summary missing or empty",
        input,
        output: env,
      });
      continue;
    }

    // Push always costs 2 stress.
    if (env.state_delta.stress.cost !== 2) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `stress.cost expected 2, got ${env.state_delta.stress.cost}`,
        input,
        output: env,
      });
      continue;
    }
    if (env.state_delta.stress.previous !== startStress) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `stress.previous=${env.state_delta.stress.previous} but seeded ${startStress}`,
        input,
        output: env,
      });
      continue;
    }
    if (env.state_delta.stress.max !== stressMaxBefore) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `stress.max changed: ${stressMaxBefore} → ${env.state_delta.stress.max}`,
        input,
        output: env,
      });
      continue;
    }

    // Trauma branch coherence: outcome and trauma_gained agree, character.trauma grew.
    const traumaCountAfter = saved.characters.hero.trauma?.length ?? 0;
    if (env.outcome === "trauma_gained") {
      if (!env.state_delta.trauma_gained) {
        recordFailure({
          stressor: "push_roll",
          iteration: i,
          seed: iterSeed,
          reason: "outcome=trauma_gained but state_delta.trauma_gained missing",
          input,
          output: env,
        });
        continue;
      }
      if (traumaCountAfter !== traumaCountBefore + 1) {
        recordFailure({
          stressor: "push_roll",
          iteration: i,
          seed: iterSeed,
          reason: `trauma_gained but character.trauma length ${traumaCountBefore} → ${traumaCountAfter}`,
          input,
          output: env,
        });
        continue;
      }
    } else {
      if (env.state_delta.trauma_gained) {
        recordFailure({
          stressor: "push_roll",
          iteration: i,
          seed: iterSeed,
          reason: "outcome=pushed but trauma_gained set in state_delta",
          input,
          output: env,
        });
        continue;
      }
      if (traumaCountAfter !== traumaCountBefore) {
        recordFailure({
          stressor: "push_roll",
          iteration: i,
          seed: iterSeed,
          reason: `outcome=pushed but trauma length grew (${traumaCountBefore} → ${traumaCountAfter})`,
          input,
          output: env,
        });
        continue;
      }
    }

    // Bonus die — 1d6.
    const bonusRoll = env.result.bonusRoll;
    if (!Array.isArray(bonusRoll.rolls) || bonusRoll.rolls.length !== 1) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `bonusRoll.rolls not [1d6]: ${JSON.stringify(bonusRoll.rolls)}`,
        input,
        output: env,
      });
      continue;
    }
    const die = bonusRoll.rolls[0];
    if (die < 1 || die > 6) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `bonus die out of range [1,6]: ${die}`,
        input,
        output: env,
      });
      continue;
    }
    if (bonusRoll.total !== die) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `bonusRoll.total=${bonusRoll.total} but rolls=[${die}]`,
        input,
        output: env,
      });
      continue;
    }

    // newTotal / newMargin = original + bonus.
    if (env.result.newTotal !== originalRoll + env.result.bonus) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `newTotal=${env.result.newTotal}, expected ${originalRoll} + ${env.result.bonus}`,
        input,
        output: env,
      });
      continue;
    }
    if (env.result.newMargin !== originalMargin + env.result.bonus) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: `newMargin=${env.result.newMargin}, expected ${originalMargin} + ${env.result.bonus}`,
        input,
        output: env,
      });
      continue;
    }

    // RNG must advance — push always rolls a d6.
    if (saved.rng.cursor === rngCursorBefore) {
      recordFailure({
        stressor: "push_roll",
        iteration: i,
        seed: iterSeed,
        reason: "RNG cursor did not advance",
        input,
        output: env,
      });
      continue;
    }
  }
  return executed;
}

// ─── Stressor: resistConsequenceTool ───────────────────────────────

async function stressResistConsequence(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<number> {
  let executed = 0;
  const severities = ["minor", "moderate", "severe"] as const;
  const abilities = ["STR", "AGI", "WIT", "CON"] as const;

  for (let i = 0; i < iterations; i++) {
    executed++;
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const store = makeStore(session);
    const ctx = store.ctx;

    // Random pre-roll stress so trauma branch fires occasionally.
    session.characters.hero.stress = { current: Math.floor(rng() * 10), max: 9 };
    const startStress = session.characters.hero.stress.current;
    const traumaCountBefore = session.characters.hero.trauma?.length ?? 0;
    const rngCursorBefore = session.rng.cursor;

    const input = ResistConsequenceInputSchema.parse({
      sessionId: session.metadata.id,
      characterId: "hero",
      severity: pick(rng, severities),
      resistAbility: pick(rng, abilities),
    });

    let env: ResistConsequenceEnvelope;
    try {
      env = (await resistConsequenceTool.handler(input, ctx)) as ResistConsequenceEnvelope;
    } catch (err) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: `handler threw: ${err instanceof Error ? err.message : String(err)}`,
        input,
      });
      continue;
    }

    const saved = store.read();

    if (env.status !== "ok") {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: `status !== "ok" (${env.status})`,
        input,
        output: env,
      });
      continue;
    }
    if (
      env.outcome !== "reduced" &&
      env.outcome !== "absorbed" &&
      env.outcome !== "trauma_gained"
    ) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: `unexpected outcome: ${env.outcome}`,
        input,
        output: env,
      });
      continue;
    }
    if (typeof env.summary !== "string" || env.summary.length === 0) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: "summary missing or empty",
        input,
        output: env,
      });
      continue;
    }

    // Stress cost is bounded by severity. Base costs: minor=1, moderate=2,
    // severe=3. Reduction can lower it (engine docs imply halving on a
    // good resist roll). Cost must be ≥ 0 and ≤ severity-base.
    const baseCost = input.severity === "minor" ? 1 : input.severity === "moderate" ? 2 : 3;
    const cost = env.state_delta.stress.cost;
    if (cost < 0 || cost > baseCost) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: `cost=${cost} outside [0, ${baseCost}] for ${input.severity}`,
        input,
        output: env,
      });
      continue;
    }
    if (env.state_delta.stress.previous !== startStress) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: `stress.previous=${env.state_delta.stress.previous} but seeded ${startStress}`,
        input,
        output: env,
      });
      continue;
    }

    // Trauma branch coherence.
    const traumaCountAfter = saved.characters.hero.trauma?.length ?? 0;
    if (env.outcome === "trauma_gained") {
      if (!env.state_delta.trauma_gained) {
        recordFailure({
          stressor: "resist_consequence",
          iteration: i,
          seed: iterSeed,
          reason: "outcome=trauma_gained but state_delta.trauma_gained missing",
          input,
          output: env,
        });
        continue;
      }
      if (traumaCountAfter !== traumaCountBefore + 1) {
        recordFailure({
          stressor: "resist_consequence",
          iteration: i,
          seed: iterSeed,
          reason: `trauma length ${traumaCountBefore} → ${traumaCountAfter}`,
          input,
          output: env,
        });
        continue;
      }
    } else if (traumaCountAfter !== traumaCountBefore) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: `outcome=${env.outcome} but trauma grew (${traumaCountBefore} → ${traumaCountAfter})`,
        input,
        output: env,
      });
      continue;
    }

    // RNG must advance — resist rolls the ability die.
    if (saved.rng.cursor === rngCursorBefore) {
      recordFailure({
        stressor: "resist_consequence",
        iteration: i,
        seed: iterSeed,
        reason: "RNG cursor did not advance",
        input,
        output: env,
      });
      continue;
    }
  }
  return executed;
}

// ─── Stressor: advanceTimeTool ─────────────────────────────────────

function totalMinutes(g: { day: number; hour: number; minute: number }): number {
  return g.day * 24 * 60 + g.hour * 60 + g.minute;
}

async function stressAdvanceTime(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<number> {
  let executed = 0;
  for (let i = 0; i < iterations; i++) {
    executed++;
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    // Seed a few deadlines at varying offsets so the prune path is
    // exercised on most iterations. Each deadline expires at a
    // randomized offset between 1 and 480 minutes from now.
    const baseTime = session.gameTime!;
    const baseTotal = totalMinutes(baseTime);
    const deadlineCount = 1 + Math.floor(rng() * 3);
    for (let d = 0; d < deadlineCount; d++) {
      const offsetMin = 1 + Math.floor(rng() * 480);
      const expiresAtTotal = baseTotal + offsetMin;
      const day = Math.floor(expiresAtTotal / (24 * 60));
      const remainder = expiresAtTotal - day * 24 * 60;
      const hour = Math.floor(remainder / 60);
      const minute = remainder % 60;
      session.deadlines.push({
        id: `deadline-${d}`,
        name: `Deadline ${d}`,
        description: "stress fixture",
        expiresAt: { day, hour, minute },
        warnOnApproach: true,
        flagOnExpire: undefined,
      } as unknown as (typeof session.deadlines)[number]);
    }
    const store = makeStore(session);
    const ctx = store.ctx;

    const minutes = 1 + Math.floor(rng() * 720);
    const input = AdvanceTimeInputSchema.parse({
      sessionId: session.metadata.id,
      minutes,
    });

    const previousTotal = totalMinutes(session.gameTime!);
    const expectedExpired = session.deadlines.filter(
      (d) => totalMinutes(d.expiresAt) <= previousTotal + minutes
    ).length;
    const expectedRemaining = session.deadlines.length - expectedExpired;

    let out: AdvanceTimeOutput;
    try {
      out = (await advanceTimeTool.handler(input, ctx)) as AdvanceTimeOutput;
    } catch (err) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `handler threw: ${err instanceof Error ? err.message : String(err)}`,
        input,
      });
      continue;
    }

    const saved = store.read();

    // Time math
    if (out.advanced !== minutes) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `advanced=${out.advanced}, expected ${minutes}`,
        input,
        output: out,
      });
      continue;
    }
    const expectedTotal = previousTotal + minutes;
    const gotTotal = totalMinutes(out.current);
    if (gotTotal !== expectedTotal) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `time math: previous+minutes=${expectedTotal}, current=${gotTotal}`,
        input,
        output: out,
      });
      continue;
    }
    if (out.current.hour < 0 || out.current.hour > 23) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `hour out of [0,23]: ${out.current.hour}`,
        input,
        output: out,
      });
      continue;
    }
    if (out.current.minute < 0 || out.current.minute > 59) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `minute out of [0,59]: ${out.current.minute}`,
        input,
        output: out,
      });
      continue;
    }

    // Deadline pruning — the post-call session should have exactly
    // `expectedRemaining` deadlines left, and out.expiredDeadlines should
    // name `expectedExpired` of them.
    const remaining = saved.deadlines.length;
    if (remaining !== expectedRemaining) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `${remaining} deadlines remain, expected ${expectedRemaining}`,
        input,
        output: out,
      });
      continue;
    }
    const expiredReported = out.expiredDeadlines?.length ?? 0;
    if (expiredReported !== expectedExpired) {
      recordFailure({
        stressor: "advance_time",
        iteration: i,
        seed: iterSeed,
        reason: `expiredDeadlines reports ${expiredReported}, expected ${expectedExpired}`,
        input,
        output: out,
      });
      continue;
    }
  }
  return executed;
}

// ─── Stressor: tickClockTool ───────────────────────────────────────

interface SeedClockOpts {
  id: string;
  name: string;
  totalStages: number;
  currentStage: number;
  paused?: boolean;
  setFlagsAtCurrent?: string[];
}

function seedClock(session: SessionState, opts: SeedClockOpts): void {
  const stages = Array.from({ length: opts.totalStages }, (_, idx) => ({
    id: `${opts.id}-s${idx}`,
    name: `Stage ${idx}`,
    description: `Stage ${idx} description`,
    consequences:
      idx === opts.currentStage + 1 && opts.setFlagsAtCurrent
        ? { setFlags: opts.setFlagsAtCurrent }
        : {},
  }));
  if (!session.activeClocks) session.activeClocks = [];
  session.activeClocks.push({
    clockId: opts.id,
    situationId: `situation-${opts.id}`,
    name: opts.name,
    doom: `Doom of ${opts.name}`,
    currentStage: opts.currentStage,
    startedAt: { ...session.gameTime! },
    paused: opts.paused ?? false,
    totalStages: opts.totalStages,
    stages,
  } as unknown as NonNullable<SessionState["activeClocks"]>[number]);
}

async function stressTickClock(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<number> {
  let executed = 0;
  for (let i = 0; i < iterations; i++) {
    executed++;
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);

    // Decide: tick a normal clock, tick at-doom clock, or tick paused (expect throw).
    const scenario = pick(rng, ["normal", "doom", "paused"] as const);
    const totalStages = 4 + Math.floor(rng() * 5); // 4..8
    const currentStage =
      scenario === "doom" ? totalStages - 1 : Math.floor(rng() * (totalStages - 1));
    const flagToSet = `flag-${iterSeed}`;
    seedClock(session, {
      id: "clock-1",
      name: "Test Clock",
      totalStages,
      currentStage,
      paused: scenario === "paused",
      setFlagsAtCurrent: [flagToSet],
    });
    const store = makeStore(session);
    const ctx = store.ctx;

    const flagsBefore = [...session.flags];
    const activeClocksBefore = session.activeClocks!.length;

    const input = TickClockInputSchema.parse({
      sessionId: session.metadata.id,
      clockId: "clock-1",
    });

    let out: TickClockOutput | undefined;
    let threw = false;
    try {
      out = (await tickClockTool.handler(input, ctx)) as TickClockOutput;
    } catch {
      threw = true;
    }

    const saved = store.read();

    if (scenario === "paused") {
      if (!threw) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: "paused clock did not throw",
          input,
          output: out,
        });
      }
      continue;
    }

    if (threw || !out) {
      recordFailure({
        stressor: "tick_clock",
        iteration: i,
        seed: iterSeed,
        reason: `unexpected throw on ${scenario} scenario`,
        input,
      });
      continue;
    }

    if (typeof out.message !== "string" || out.message.length === 0) {
      recordFailure({
        stressor: "tick_clock",
        iteration: i,
        seed: iterSeed,
        reason: "message missing or empty",
        input,
        output: out,
      });
      continue;
    }

    if (scenario === "doom") {
      if (!out.clockRemoved) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: "at-doom tick did not set clockRemoved",
          input,
          output: out,
        });
        continue;
      }
      if (saved.activeClocks!.length !== activeClocksBefore - 1) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `at-doom: active clock count ${activeClocksBefore} → ${saved.activeClocks!.length}`,
          input,
          output: out,
        });
        continue;
      }
      if (!out.finalStage) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: "at-doom: finalStage missing",
          input,
          output: out,
        });
        continue;
      }
    } else {
      // Normal advance.
      if (out.clockRemoved) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: "non-doom tick set clockRemoved",
          input,
          output: out,
        });
        continue;
      }
      if (
        !out.previousStage ||
        !out.currentStage ||
        out.currentStage.stage !== out.previousStage.stage + 1
      ) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `stage advance off: previous=${out.previousStage?.stage} current=${out.currentStage?.stage}`,
          input,
          output: out,
        });
        continue;
      }
      if (typeof out.stagesRemaining !== "number" || out.stagesRemaining < 0) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `stagesRemaining invalid: ${out.stagesRemaining}`,
          input,
          output: out,
        });
        continue;
      }
      // Flag we attached to the new stage (index currentStage+1 in seed,
      // i.e. the stage we just advanced into) should now be set.
      if (out.flagsSet.includes(flagToSet) && !saved.flags.includes(flagToSet)) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `flagsSet reported ${flagToSet} but saved.flags missing it`,
          input,
          output: out,
        });
        continue;
      }
      if (saved.flags.length < flagsBefore.length) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: "saved.flags shrank on a non-removeFlags tick",
          input,
          output: out,
        });
        continue;
      }
    }
  }
  return executed;
}

// ─── CLI ────────────────────────────────────────────────────────────

export const STRESSORS = [
  "attack",
  "roll_test",
  "push_roll",
  "resist_consequence",
  "advance_time",
  "tick_clock",
] as const;
export type StressorName = (typeof STRESSORS)[number];

/** Upper bound on `--iterations` — a typo should not become a multi-hour run. */
export const MAX_ITERATIONS = 1_000_000;

export interface CliArgs {
  iterations: number;
  seed: number;
  tool?: StressorName;
  verbose: boolean;
  help: boolean;
}

export const USAGE =
  "Usage: tsx scripts/engine-stress.ts [--iterations N] [--seed S]" +
  ` [--tool ${STRESSORS.join("|")}] [--verbose]`;

/** Strict decimal integer — rejects "", "1e3", "0x10", "1.5", "12abc". */
function integerOption(option: string, value: string | undefined, min: number, max: number) {
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${option} requires a value`);
  }
  const n = /^-?\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`${option} must be an integer from ${min} to ${max} (got ${value})`);
  }
  return n;
}

/**
 * Parse argv. Throws on anything that would run zero or unintended
 * work: a missing value, a non-integer or out-of-range count or seed,
 * an unknown stressor, or an unknown flag.
 */
export function parseCli(argv: string[]): CliArgs {
  const args: CliArgs = { iterations: 1000, seed: 42, verbose: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--iterations") {
      args.iterations = integerOption(a, argv[++i], 1, MAX_ITERATIONS);
    } else if (a === "--seed") {
      // Iteration seeds are `seed + i`; keep them in Mulberry32's 32-bit range.
      args.seed = integerOption(a, argv[++i], 0, 0xffffffff - MAX_ITERATIONS);
    } else if (a === "--tool") {
      const tool = argv[++i];
      if (!STRESSORS.includes(tool as StressorName)) {
        throw new Error(`--tool must be one of ${STRESSORS.join(", ")} (got ${tool ?? "nothing"})`);
      }
      args.tool = tool as StressorName;
    } else if (a === "--verbose") {
      args.verbose = true;
    } else if (a === "--help" || a === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  return args;
}

export interface StressorResult {
  name: StressorName;
  /** Iterations the stressor actually evaluated. */
  executed: number;
  /** Distinct iterations with at least one failure. */
  failedIterations: number;
  elapsedMs: number;
}

export interface StressRun {
  results: StressorResult[];
  failures: Failure[];
}

type Stressor = (
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
) => Promise<number>;

const STRESSOR_FNS: Record<StressorName, Stressor> = {
  attack: stressAttack,
  roll_test: stressRollTest,
  push_roll: stressPushRoll,
  resist_consequence: stressResistConsequence,
  advance_time: stressAdvanceTime,
  tick_clock: stressTickClock,
};

/** Run the selected stressors and report exactly what was executed. */
export async function runStress(cli: CliArgs): Promise<StressRun> {
  const failures: Failure[] = [];
  const results: StressorResult[] = [];
  const names = cli.tool ? [cli.tool] : [...STRESSORS];
  for (const name of names) {
    const before = failures.length;
    const t0 = Date.now();
    const executed = await STRESSOR_FNS[name](cli.iterations, cli.seed, (f) => failures.push(f));
    const failedIterations = new Set(failures.slice(before).map((f) => f.iteration)).size;
    results.push({ name, executed, failedIterations, elapsedMs: Date.now() - t0 });
  }
  return { results, failures };
}

/**
 * The CLI outcome: 0 only when every selected stressor ran its full
 * iteration count and nothing failed. Zero executed work is a failure,
 * never a pass.
 */
export function exitCodeFor(cli: CliArgs, run: StressRun): number {
  const executed = run.results.reduce((sum, r) => sum + r.executed, 0);
  if (run.results.length === 0 || executed === 0) return 2;
  if (run.results.some((r) => r.executed !== cli.iterations)) return 2;
  return run.failures.length === 0 ? 0 : 1;
}

function report(cli: CliArgs, run: StressRun, totalMs: number): void {
  for (const r of run.results) {
    const passed = r.executed - r.failedIterations;
    const status = r.failedIterations === 0 && r.executed === cli.iterations ? "✓" : "✗";
    const perIter = r.executed > 0 ? (r.elapsedMs / r.executed).toFixed(2) : "n/a";
    console.log(
      `${status} ${r.name.padEnd(12)}  ${passed}/${r.executed} pass of ${cli.iterations} requested  (${r.elapsedMs}ms, ${perIter}ms/iter)`
    );
  }

  const { failures } = run;
  if (failures.length > 0) {
    console.log(`\n${failures.length} failure(s):\n`);
    const byStressor = new Map<string, Failure[]>();
    for (const f of failures) {
      const list = byStressor.get(f.stressor) ?? [];
      list.push(f);
      byStressor.set(f.stressor, list);
    }
    for (const [stressor, list] of byStressor) {
      console.log(`  ── ${stressor} (${list.length}):`);
      const sample = cli.verbose ? list : list.slice(0, 5);
      for (const f of sample) {
        console.log(`    seed=${f.seed} iter=${f.iteration}: ${f.reason}`);
        if (cli.verbose) {
          console.log(`      input: ${JSON.stringify(f.input)}`);
          if (f.output) console.log(`      output: ${JSON.stringify(f.output).slice(0, 200)}`);
        }
      }
      if (!cli.verbose && list.length > 5) {
        console.log(`    … and ${list.length - 5} more (run with --verbose to see all)`);
      }
    }
  }

  const executed = run.results.reduce((sum, r) => sum + r.executed, 0);
  console.log(
    `\nTotal: ${executed} iterations executed in ${totalMs}ms — ${failures.length} failure(s)\n`
  );
}

/** CLI entry. Returns the exit code instead of exiting, so tests can drive it. */
export async function main(argv: string[]): Promise<number> {
  let cli: CliArgs;
  try {
    cli = parseCli(argv);
  } catch (err) {
    console.error(`[engine-stress] ${err instanceof Error ? err.message : String(err)}`);
    console.error(USAGE);
    return 2;
  }
  if (cli.help) {
    console.log(USAGE);
    return 0;
  }
  const count = cli.tool ? 1 : STRESSORS.length;
  console.log(
    `\nEngine stress harness — ${cli.iterations} iterations × ${count} stressor(s), seed=${cli.seed}\n`
  );
  const t0 = Date.now();
  const run = await runStress(cli);
  report(cli, run, Date.now() - t0);
  const code = exitCodeFor(cli, run);
  if (code === 2) console.error("[engine-stress] executed work did not match the request");
  return code;
}

// Importing this module (tests) must not run the CLI.
const isMain = Boolean(
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error("[engine-stress] crashed:", err);
      process.exit(2);
    }
  );
}
