/**
 * #1221: the clock snapshot rejects segment/filled values no producer should
 * emit — non-integers, a clock with fewer than one segment, a negative fill,
 * and a fill above the segment count.
 */

import { describe, it, expect } from "vitest";
import { ClockSnapshotSchema } from "../snapshots.js";

const base = { id: "clock-1", name: "The Tide Rises" };
const parse = (segments: number, filled: number) =>
  ClockSnapshotSchema.safeParse({ ...base, segments, filled });

describe("ClockSnapshotSchema", () => {
  it("accepts filled within range", () => {
    expect(parse(4, 2).success).toBe(true);
  });

  it("accepts filled == 0", () => {
    expect(parse(4, 0).success).toBe(true);
  });

  it("accepts filled == segments", () => {
    expect(parse(4, 4).success).toBe(true);
  });

  it("accepts a one-segment clock", () => {
    expect(parse(1, 1).success).toBe(true);
  });

  it("rejects filled > segments on the filled path", () => {
    const result = parse(4, 5);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([["filled"]]);
  });

  it("rejects negative filled", () => {
    expect(parse(4, -1).success).toBe(false);
  });

  it("rejects non-integer filled", () => {
    expect(parse(4, 1.5).success).toBe(false);
  });

  it("rejects non-integer segments", () => {
    expect(parse(4.5, 2).success).toBe(false);
  });

  it("rejects segments == 0", () => {
    expect(parse(0, 0).success).toBe(false);
  });

  it("rejects negative segments", () => {
    expect(parse(-2, 0).success).toBe(false);
  });
});
