/**
 * #1221: the snapshot's clock segment pair must always satisfy
 * ClockSnapshotSchema — integer segments >= 1 and 0 <= filled <= segments —
 * so a stored clock outside that range never makes the frame read throw.
 */

import { describe, it, expect } from "vitest";
import { ClockSnapshotSchema } from "@mythxengine/types";
import { readClockSegments } from "../sync";

describe("readClockSegments", () => {
  it("surfaces the 0-based currentStage as a filled count", () => {
    expect(readClockSegments({ currentStage: 1, totalStages: 4 })).toEqual({
      segments: 4,
      filled: 2,
    });
  });

  it("reads a not-yet-started clock as filled 0", () => {
    expect(readClockSegments({ currentStage: null, totalStages: 4 })).toEqual({
      segments: 4,
      filled: 0,
    });
    expect(readClockSegments({ totalStages: 4 })).toEqual({ segments: 4, filled: 0 });
  });

  it("caps filled at segments for a completed clock", () => {
    expect(readClockSegments({ currentStage: 4, totalStages: 4 })).toEqual({
      segments: 4,
      filled: 4,
    });
  });

  it("falls back to the stage list length, then 4", () => {
    const stages = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ];
    expect(readClockSegments({ currentStage: 0, stages })).toEqual({ segments: 2, filled: 1 });
    expect(readClockSegments({ currentStage: 0 })).toEqual({ segments: 4, filled: 1 });
  });

  it("never emits a clock the snapshot schema rejects", () => {
    const stored = [
      { currentStage: 0, totalStages: 0 },
      { currentStage: 0, stages: [] },
      { currentStage: 2.6, totalStages: 3.4 },
      { currentStage: -3, totalStages: -1 },
      { currentStage: 9, totalStages: 2 },
      { currentStage: Number.NaN, totalStages: Number.POSITIVE_INFINITY },
    ];
    for (const clock of stored) {
      const pair = readClockSegments(clock);
      expect(ClockSnapshotSchema.safeParse({ id: "c", name: "C", ...pair }).success).toBe(true);
    }
  });
});
