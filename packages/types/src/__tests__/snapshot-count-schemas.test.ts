/**
 * #1224: snapshot fields that are whole counts reject fractional values,
 * count fields reject negatives, stress current may not exceed max, and a
 * clock event's filled may not exceed its totalSegments.
 */

import { describe, it, expect } from "vitest";
import {
  CharacterSnapshotSchema,
  ClockEventSchema,
  CombatSnapshotSchema,
  CombatantSnapshotSchema,
  StressChangedEventSchema,
  TestResolvedEventSchema,
  TimeSnapshotSchema,
} from "../snapshots.js";
import { FrameCombatSchema, OutcomeTierSchema } from "../frames.js";

const character = (stress: { current: number; max: number }) =>
  CharacterSnapshotSchema.safeParse({
    id: "rook",
    name: "Rook",
    hp: 7,
    maxHp: 7,
    conditions: [],
    isPlayer: true,
    stress,
  });

const combatant = (initiative: number) =>
  CombatantSnapshotSchema.safeParse({
    id: "gull",
    name: "Gull",
    hp: 3,
    maxHp: 3,
    initiative,
    isEnemy: true,
  });

const combat = (round: number) =>
  CombatSnapshotSchema.safeParse({ active: true, round, currentTurnId: null, combatants: [] });

const frameCombat = (round: number) =>
  FrameCombatSchema.safeParse({ round, enemies: [], initiative: [] });

const testResolved = (outcome: string) =>
  TestResolvedEventSchema.safeParse({
    timestamp: "2026-11-28T00:00:00Z",
    type: "TEST_RESOLVED",
    payload: { characterName: "Rook", skill: "athletics", outcome, margin: -2 },
  });

const time = (t: { day?: number; hour?: number; minute?: number }) =>
  TimeSnapshotSchema.safeParse({ day: 1, hour: 6, minute: 0, formatted: "Day 1, 6:00", ...t });

const clockEvent = (totalSegments: number, filled: number) =>
  ClockEventSchema.safeParse({
    timestamp: "2026-11-28T00:00:00Z",
    type: "CLOCK_TICKED",
    payload: { clockId: "tide", clockName: "The Tide", totalSegments, filled, clockType: "countdown" },
  });

const stressEvent = (s: { previousStress?: number; newStress?: number; maxStress?: number }) =>
  StressChangedEventSchema.safeParse({
    timestamp: "2026-11-28T00:00:00Z",
    type: "STRESS_CHANGED",
    payload: { characterId: "rook", previousStress: 2, newStress: 4, maxStress: 9, ...s },
  });

describe("CharacterSnapshotSchema stress", () => {
  it("accepts whole counts with current <= max", () => {
    expect(character({ current: 0, max: 9 }).success).toBe(true);
    expect(character({ current: 9, max: 9 }).success).toBe(true);
  });

  it("rejects fractional current", () => {
    expect(character({ current: 1.5, max: 9 }).success).toBe(false);
  });

  it("rejects fractional max", () => {
    expect(character({ current: 1, max: 9.5 }).success).toBe(false);
  });

  it("rejects negative current", () => {
    expect(character({ current: -1, max: 9 }).success).toBe(false);
  });

  it("rejects negative max", () => {
    expect(character({ current: 0, max: -1 }).success).toBe(false);
  });

  it("rejects current > max on the stress.current path", () => {
    const result = character({ current: 10, max: 9 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([["stress", "current"]]);
  });
});

describe("CombatantSnapshotSchema initiative", () => {
  it("accepts integer initiative, including negative", () => {
    expect(combatant(14).success).toBe(true);
    expect(combatant(-2).success).toBe(true);
  });

  it("rejects fractional initiative", () => {
    expect(combatant(12.5).success).toBe(false);
  });
});

describe("CombatSnapshotSchema round", () => {
  it("accepts whole rounds", () => {
    expect(combat(0).success).toBe(true);
    expect(combat(3).success).toBe(true);
  });

  it("rejects fractional round", () => {
    expect(combat(1.5).success).toBe(false);
  });

  it("rejects negative round", () => {
    expect(combat(-1).success).toBe(false);
  });
});

describe("TimeSnapshotSchema", () => {
  it("accepts whole day/hour/minute", () => {
    expect(time({}).success).toBe(true);
    expect(time({ day: 0, hour: 0, minute: 0 }).success).toBe(true);
  });

  for (const field of ["day", "hour", "minute"] as const) {
    it(`rejects fractional ${field}`, () => {
      expect(time({ [field]: 1.5 }).success).toBe(false);
    });

    it(`rejects negative ${field}`, () => {
      expect(time({ [field]: -1 }).success).toBe(false);
    });
  }
});

describe("ClockEventSchema payload", () => {
  it("accepts filled within totalSegments", () => {
    expect(clockEvent(4, 0).success).toBe(true);
    expect(clockEvent(4, 4).success).toBe(true);
  });

  it("rejects fractional totalSegments", () => {
    expect(clockEvent(4.5, 2).success).toBe(false);
  });

  it("rejects fractional filled", () => {
    expect(clockEvent(4, 1.5).success).toBe(false);
  });

  it("rejects negative totalSegments", () => {
    expect(clockEvent(-1, 0).success).toBe(false);
  });

  it("rejects negative filled", () => {
    expect(clockEvent(4, -1).success).toBe(false);
  });

  it("rejects filled > totalSegments on the filled path", () => {
    const result = clockEvent(4, 5);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([["payload", "filled"]]);
  });
});

describe("StressChangedEventSchema payload", () => {
  it("accepts whole stress counts", () => {
    expect(stressEvent({}).success).toBe(true);
    expect(stressEvent({ previousStress: 0, newStress: 0, maxStress: 0 }).success).toBe(true);
  });

  for (const field of ["previousStress", "newStress", "maxStress"] as const) {
    it(`rejects fractional ${field}`, () => {
      expect(stressEvent({ [field]: 2.5 }).success).toBe(false);
    });

    it(`rejects negative ${field}`, () => {
      expect(stressEvent({ [field]: -1 }).success).toBe(false);
    });
  }
});

describe("FrameCombatSchema round (#1228)", () => {
  it("accepts whole rounds", () => {
    expect(frameCombat(0).success).toBe(true);
    expect(frameCombat(3).success).toBe(true);
  });

  it("rejects fractional round", () => {
    expect(frameCombat(1.5).success).toBe(false);
  });

  it("rejects negative round", () => {
    expect(frameCombat(-1).success).toBe(false);
  });
});

describe("TestResolvedEventSchema outcome (#1228)", () => {
  it("accepts every outcome tier", () => {
    for (const tier of OutcomeTierSchema.options) {
      expect(testResolved(tier).success).toBe(true);
    }
  });

  it("rejects an unknown tier", () => {
    expect(testResolved("mixed_success").success).toBe(false);
  });
});
