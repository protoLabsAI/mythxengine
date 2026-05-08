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
 *   pnpm tsx scripts/engine-stress.ts [--iterations N] [--seed S] [--tool attack|roll_test]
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
        "Usage: tsx scripts/engine-stress.ts [--iterations N] [--seed S] [--tool attack|roll_test] [--verbose]"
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
  if (stressors.length === 0) {
    console.error(`Unknown --tool ${cli.tool}. Known: attack, roll_test.`);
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
