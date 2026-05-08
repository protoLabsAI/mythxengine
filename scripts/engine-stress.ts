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
 *   --iterations N    Iterations per stressor. Default 1000.
 *   --seed S          Mulberry32 seed for the input generator. Same
 *                     seed → same fuzz sequence. Default: 42.
 *   --tool <name>     Run only the named stressor. Default: all.
 *   --verbose         Print every failure detail. Default: print first
 *                     5 failures per stressor + counts.
 *
 * ─── Exit codes ────────────────────────────────────────────────────
 *
 *   0  all stressors passed
 *   1  one or more stressors had failures (CI gate)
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

function makeContext(session: SessionState): ToolContext {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);
  const sessionManager: ISessionManager = {
    get: async (id) => sessions.get(id) ?? null,
    getOrCreate: async (id) => sessions.get(id)!,
    save: async (state) => {
      sessions.set(state.metadata.id, state);
    },
    delete: async () => {},
    list: async () => Array.from(sessions.keys()),
  };
  const worldPackManager: IWorldPackManager = {
    get: async () => null,
    save: async () => {},
    delete: async () => {},
    list: async () => [],
  };
  const eventBus: IEventBus = {
    publish: () => {},
    subscribe: () => () => {},
    psubscribe: () => () => {},
  };
  return {
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: async () => getDefaultRulesContext(),
    eventBus,
  };
}

// ─── Failure record ────────────────────────────────────────────────

interface Failure {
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
): Promise<void> {
  const positions = ["controlled", "risky", "desperate"] as const;
  const effects = ["limited", "standard", "great"] as const;
  const enemyIds = ["goblin", "ogre", "drake"] as const;

  for (let i = 0; i < iterations; i++) {
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const ctx = makeContext(session);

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
    const defenderHpAfter = session.enemies[defenderId].hp.current;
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
    if (session.rng.cursor === rngCursorBefore) {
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
}

// ─── Stressor: rollTestTool ────────────────────────────────────────

async function stressRollTest(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<void> {
  const positions = ["controlled", "risky", "desperate"] as const;
  const effects = ["limited", "standard", "great"] as const;
  const difficulties = ["easy", "standard", "hard", "extreme"] as const;
  const skills = ["combat", "stealth", "lore"] as const;
  const abilities = ["STR", "AGI", "WIT", "CON"] as const;

  for (let i = 0; i < iterations; i++) {
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const ctx = makeContext(session);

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
    if (session.rng.cursor === rngCursorBefore) {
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
}

// ─── Stressor: pushRollTool ────────────────────────────────────────

async function stressPushRoll(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<void> {
  for (let i = 0; i < iterations; i++) {
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const ctx = makeContext(session);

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
    const traumaCountAfter = session.characters.hero.trauma?.length ?? 0;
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
    if (session.rng.cursor === rngCursorBefore) {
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
}

// ─── Stressor: resistConsequenceTool ───────────────────────────────

async function stressResistConsequence(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<void> {
  const severities = ["minor", "moderate", "severe"] as const;
  const abilities = ["STR", "AGI", "WIT", "CON"] as const;

  for (let i = 0; i < iterations; i++) {
    const iterSeed = rootSeed + i;
    const rng = mulberry32(iterSeed);
    const session = makeSession(iterSeed);
    const ctx = makeContext(session);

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
    const traumaCountAfter = session.characters.hero.trauma?.length ?? 0;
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
    if (session.rng.cursor === rngCursorBefore) {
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
}

// ─── Stressor: advanceTimeTool ─────────────────────────────────────

function totalMinutes(g: { day: number; hour: number; minute: number }): number {
  return g.day * 24 * 60 + g.hour * 60 + g.minute;
}

async function stressAdvanceTime(
  iterations: number,
  rootSeed: number,
  recordFailure: (f: Failure) => void
): Promise<void> {
  for (let i = 0; i < iterations; i++) {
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
    const ctx = makeContext(session);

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
    const remaining = session.deadlines.length;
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
): Promise<void> {
  for (let i = 0; i < iterations; i++) {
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
    const ctx = makeContext(session);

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
      if (session.activeClocks!.length !== activeClocksBefore - 1) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `at-doom: active clock count ${activeClocksBefore} → ${session.activeClocks!.length}`,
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
        out.currentStage.index !== out.previousStage.index + 1
      ) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `stage advance off: previous=${out.previousStage?.index} current=${out.currentStage?.index}`,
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
      if (out.flagsSet.includes(flagToSet) && !session.flags.includes(flagToSet)) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: `flagsSet reported ${flagToSet} but session.flags missing it`,
          input,
          output: out,
        });
        continue;
      }
      if (session.flags.length < flagsBefore.length) {
        recordFailure({
          stressor: "tick_clock",
          iteration: i,
          seed: iterSeed,
          reason: "session.flags shrank on a non-removeFlags tick",
          input,
          output: out,
        });
        continue;
      }
    }
  }
}

// ─── CLI ────────────────────────────────────────────────────────────

interface CliArgs {
  iterations: number;
  seed: number;
  tool?: string;
  verbose: boolean;
}

function parseCli(argv: string[]): CliArgs {
  const args: CliArgs = { iterations: 1000, seed: 42, verbose: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--iterations") {
      args.iterations = parseInt(argv[++i], 10);
    } else if (a === "--seed") {
      args.seed = parseInt(argv[++i], 10);
    } else if (a === "--tool") {
      args.tool = argv[++i];
    } else if (a === "--verbose") {
      args.verbose = true;
    } else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: tsx scripts/engine-stress.ts [--iterations N] [--seed S]" +
          " [--tool attack|roll_test|push_roll|resist_consequence|advance_time|tick_clock] [--verbose]"
      );
      process.exit(0);
    }
  }
  return args;
}

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2));
  const failures: Failure[] = [];
  const record = (f: Failure) => failures.push(f);

  const stressors: Array<[string, () => Promise<void>]> = [];
  if (!cli.tool || cli.tool === "attack") {
    stressors.push(["attack", () => stressAttack(cli.iterations, cli.seed, record)]);
  }
  if (!cli.tool || cli.tool === "roll_test") {
    stressors.push(["roll_test", () => stressRollTest(cli.iterations, cli.seed, record)]);
  }
  if (!cli.tool || cli.tool === "push_roll") {
    stressors.push(["push_roll", () => stressPushRoll(cli.iterations, cli.seed, record)]);
  }
  if (!cli.tool || cli.tool === "resist_consequence") {
    stressors.push([
      "resist_consequence",
      () => stressResistConsequence(cli.iterations, cli.seed, record),
    ]);
  }
  if (!cli.tool || cli.tool === "advance_time") {
    stressors.push(["advance_time", () => stressAdvanceTime(cli.iterations, cli.seed, record)]);
  }
  if (!cli.tool || cli.tool === "tick_clock") {
    stressors.push(["tick_clock", () => stressTickClock(cli.iterations, cli.seed, record)]);
  }
  if (stressors.length === 0) {
    console.error(
      `Unknown --tool ${cli.tool}. Known: attack, roll_test, push_roll, resist_consequence, advance_time, tick_clock.`
    );
    process.exit(2);
  }

  console.log(
    `\nEngine stress harness — ${cli.iterations} iterations × ${stressors.length} stressor(s), seed=${cli.seed}\n`
  );

  const t0 = Date.now();
  for (const [name, run] of stressors) {
    const before = failures.length;
    const sT0 = Date.now();
    await run();
    const elapsed = Date.now() - sT0;
    const failed = failures.length - before;
    const passed = cli.iterations - failed;
    const status = failed === 0 ? "✓" : "✗";
    console.log(
      `${status} ${name.padEnd(12)}  ${passed}/${cli.iterations} pass  (${elapsed}ms, ${(elapsed / cli.iterations).toFixed(2)}ms/iter)`
    );
  }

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

  const totalMs = Date.now() - t0;
  console.log(
    `\nTotal: ${cli.iterations * stressors.length} iterations in ${totalMs}ms — ${failures.length} failure(s)\n`
  );
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("[engine-stress] crashed:", err);
  process.exit(2);
});
