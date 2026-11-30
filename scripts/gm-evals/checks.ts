/**
 * The GM eval check evaluator (#1291 E1) — pure: a check and a recorded
 * turn in, a verdict out. No model, no I/O; run.ts builds the record from
 * the frame request ledger and the session row, the tests build it by hand.
 */
import type { OutcomeTier } from "@mythxengine/types";
import {
  NARRATION_EVENT,
  PLAYER_TOKEN,
  type GmEvalCase,
  type GmEvalCheck,
  type JsonValue,
} from "./cases";

/** One thing the graded turn did, in the order it happened. */
export type TurnEvent =
  | {
      type: "tool";
      name: string;
      /** What the tool returned (the ledger's stored result); absent when unknown. */
      output?: unknown;
    }
  /** The turn's first narration delta. */
  | { type: "narration" };

/** Everything the checks read about one graded turn. */
export interface TurnObservation {
  /** Tool calls and the first narration delta, in time order. */
  events: readonly TurnEvent[];
  /** Where the graded turn paused, if it did. */
  pausedAt: "stakes" | "decide" | null;
  playerCharacterId: string;
  /** Session state right before / after the graded turn. */
  stateBefore: unknown;
  stateAfter: unknown;
}

export type CheckStatus = "pass" | "fail" | "skip";

export interface CheckResult {
  status: CheckStatus;
  /** A one-line account of the verdict. */
  detail: string;
}

export interface CaseRunResult {
  /** True when no check failed (skipped checks don't fail a run). */
  passed: boolean;
  checks: Array<{ check: GmEvalCheck; result: CheckResult }>;
}

// ─── Reading the record ──────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const ROLL_TOOLS = new Set(["roll_test", "attack"]);
const OUTCOMES: ReadonlySet<string> = new Set<OutcomeTier>([
  "critical_success",
  "success",
  "partial",
  "failure",
  "critical_failure",
]);

/**
 * The outcome of the turn's first roll_test/attack that reported one. A
 * roll the gate denied carries no outcome and is skipped, so a refused
 * roll the GM retried still gates the outcome-dependent checks on the
 * retry's result.
 */
export function firstRollOutcome(events: readonly TurnEvent[]): OutcomeTier | null {
  for (const event of events) {
    if (event.type !== "tool" || !ROLL_TOOLS.has(event.name)) continue;
    const outcome = isRecord(event.output) ? event.output.outcome : undefined;
    if (typeof outcome === "string" && OUTCOMES.has(outcome)) return outcome as OutcomeTier;
  }
  return null;
}

function eventName(event: TurnEvent): string {
  return event.type === "tool" ? event.name : NARRATION_EVENT;
}

function firstIndex(events: readonly TurnEvent[], name: string): number {
  return events.findIndex((event) => eventName(event) === name);
}

/**
 * The value at a dotted path, "$player" standing for the player's id.
 * Missing (or undefined) reads as null, so a check can assert absence.
 */
export function readPath(state: unknown, path: string, playerCharacterId: string): unknown {
  let current: unknown = state;
  for (const raw of path.split(".")) {
    const key = raw === PLAYER_TOKEN ? playerCharacterId : raw;
    if (Array.isArray(current) && /^\d+$/.test(key)) {
      current = current[Number(key)];
    } else if (isRecord(current)) {
      current = current[key];
    } else {
      return null;
    }
    if (current === undefined) return null;
  }
  return current ?? null;
}

/** Structural equality over JSON-shaped values; object key order is ignored. */
export function jsonEqual(actual: unknown, expected: JsonValue): boolean {
  if (expected === null || typeof expected !== "object") return actual === expected;
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, i) => jsonEqual(actual[i], item))
    );
  }
  if (!isRecord(actual)) return false;
  const keys = Object.keys(expected);
  const actualKeys = Object.keys(actual).filter((k) => actual[k] !== undefined);
  return (
    actualKeys.length === keys.length &&
    keys.every(
      (k) => Object.prototype.hasOwnProperty.call(actual, k) && jsonEqual(actual[k], expected[k])
    )
  );
}

/** The player character's current stress; a character with no tracker has 0. */
export function stressOf(state: unknown, playerCharacterId: string): number | null {
  const characters = isRecord(state) ? state.characters : undefined;
  const character = isRecord(characters) ? characters[playerCharacterId] : undefined;
  if (!isRecord(character)) return null;
  const stress = character.stress;
  if (stress === undefined) return 0;
  return isRecord(stress) && typeof stress.current === "number" ? stress.current : null;
}

/** clockId → currentStage for the session's active clocks. */
export function clockStages(state: unknown): Map<string, number> {
  const stages = new Map<string, number>();
  const clocks = isRecord(state) ? state.activeClocks : undefined;
  if (!Array.isArray(clocks)) return stages;
  for (const clock of clocks) {
    if (
      isRecord(clock) &&
      typeof clock.clockId === "string" &&
      typeof clock.currentStage === "number"
    ) {
      stages.set(clock.clockId, clock.currentStage);
    }
  }
  return stages;
}

function render(value: unknown): string {
  return value === undefined ? "undefined" : JSON.stringify(value);
}

// ─── Evaluating ──────────────────────────────────────────────────────

const pass = (detail: string): CheckResult => ({ status: "pass", detail });
const fail = (detail: string): CheckResult => ({ status: "fail", detail });

/** Evaluate one check against one recorded turn. */
export function evaluateCheck(check: GmEvalCheck, obs: TurnObservation): CheckResult {
  if (check.when !== undefined) {
    const outcome = firstRollOutcome(obs.events);
    if (outcome === null || !check.when.rollOutcomeIn.includes(outcome)) {
      return {
        status: "skip",
        detail: `n/a — first roll ${outcome ?? "absent"}, applies on ${check.when.rollOutcomeIn.join("/")}`,
      };
    }
  }
  switch (check.kind) {
    case "toolCalled": {
      const count = obs.events.filter((e) => e.type === "tool" && e.name === check.name).length;
      return count > 0
        ? pass(`${check.name} called ×${count}`)
        : fail(`${check.name} was not called`);
    }
    case "toolNotCalled": {
      const count = obs.events.filter((e) => e.type === "tool" && e.name === check.name).length;
      return count === 0
        ? pass(`${check.name} not called`)
        : fail(`${check.name} was called ×${count}`);
    }
    case "calledBefore": {
      const first = firstIndex(obs.events, check.first);
      const then = firstIndex(obs.events, check.then);
      if (first === -1) return fail(`${check.first} never happened`);
      if (then === -1) return fail(`${check.then} never happened`);
      return first < then
        ? pass(`${check.first} before ${check.then}`)
        : fail(`${check.then} came before ${check.first}`);
    }
    case "paused": {
      const hit = obs.pausedAt === check.phase;
      const label = `paused at ${obs.pausedAt ?? "nothing"}`;
      return hit === check.expected
        ? pass(label)
        : fail(
            check.expected
              ? `expected a ${check.phase} pause, ${label}`
              : `unexpected ${check.phase} pause`
          );
    }
    case "stateEquals": {
      const actual = readPath(obs.stateAfter, check.path, obs.playerCharacterId);
      return jsonEqual(actual, check.value)
        ? pass(`${check.path} = ${render(check.value)}`)
        : fail(`${check.path} = ${render(actual)}, expected ${render(check.value)}`);
    }
    case "stressChanged": {
      const before = stressOf(obs.stateBefore, obs.playerCharacterId);
      const after = stressOf(obs.stateAfter, obs.playerCharacterId);
      if (before === null || after === null) return fail("player character stress unreadable");
      const moved =
        check.direction === "up"
          ? after > before
          : check.direction === "down"
            ? after < before
            : after !== before;
      const label = `stress ${before} → ${after}`;
      return moved
        ? pass(label)
        : fail(`${label} (expected ${check.direction === "any" ? "a change" : check.direction})`);
    }
    case "clockTicked": {
      const before = clockStages(obs.stateBefore);
      const after = clockStages(obs.stateAfter);
      const ticked = [...after].filter(
        ([id, stage]) =>
          (check.clockId === undefined || id === check.clockId) && stage > (before.get(id) ?? 0)
      );
      if (ticked.length > 0) {
        return pass(
          `ticked ${ticked.map(([id, stage]) => `${id} ${before.get(id) ?? 0}→${stage}`).join(", ")}`
        );
      }
      return fail(
        check.clockId === undefined ? "no clock advanced" : `${check.clockId} did not advance`
      );
    }
  }
}

/** Evaluate every check of a case against one run's recorded turn. */
export function evaluateCase(evalCase: GmEvalCase, obs: TurnObservation): CaseRunResult {
  const checks = evalCase.checks.map((check) => ({ check, result: evaluateCheck(check, obs) }));
  return { passed: checks.every((c) => c.result.status !== "fail"), checks };
}

/** A short label for a check in the report, e.g. `calledBefore(roll_test, narration)`. */
export function describeCheck(check: GmEvalCheck): string {
  switch (check.kind) {
    case "toolCalled":
    case "toolNotCalled":
      return `${check.kind}(${check.name})`;
    case "calledBefore":
      return `calledBefore(${check.first}, ${check.then})`;
    case "paused":
      return `paused(${check.phase}${check.expected ? "" : ", false"})`;
    case "stateEquals":
      return `stateEquals(${check.path})`;
    case "stressChanged":
      return `stressChanged(${check.direction})`;
    case "clockTicked":
      return `clockTicked(${check.clockId ?? "any"})`;
  }
}
