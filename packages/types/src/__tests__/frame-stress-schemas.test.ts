/**
 * #1023: the frame's stress contract rejects values no producer should emit —
 * a resist range whose min exceeds its max, a fresh tracker already over its
 * max, and a push offer with negative bonus dice or a negative stress cost.
 */

import { describe, it, expect } from "vitest";
import { FrameAwaitingSchema, FrameStressCostsSchema } from "../frames.js";

const validCosts = {
  push: 2,
  pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
  flashback: 2,
  resist: { min: 1, max: 3 },
  newTracker: { current: 0, max: 9 },
};

const validPush = {
  kind: "push" as const,
  decisionId: "d-1",
  actorId: "pc-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success" as const,
  bestReachOdds: 0.5,
  traumaCertain: false,
};

describe("FrameStressCostsSchema", () => {
  it("accepts a valid cost table", () => {
    expect(FrameStressCostsSchema.safeParse(validCosts).success).toBe(true);
  });

  it("accepts a resist range with min equal to max and a full fresh tracker", () => {
    const result = FrameStressCostsSchema.safeParse({
      ...validCosts,
      resist: { min: 2, max: 2 },
      newTracker: { current: 6, max: 6 },
    });
    expect(result.success).toBe(true);
  });

  it("rejects a resist range whose min exceeds its max", () => {
    const result = FrameStressCostsSchema.safeParse({ ...validCosts, resist: { min: 3, max: 1 } });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["resist", "min"]);
    expect(result.error?.issues[0]?.message).toMatch(/resist\.min must not exceed resist\.max/);
  });

  it("rejects a fresh tracker whose current exceeds its max", () => {
    const result = FrameStressCostsSchema.safeParse({
      ...validCosts,
      newTracker: { current: 9, max: 6 },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["newTracker", "current"]);
    expect(result.error?.issues[0]?.message).toMatch(/newTracker\.current must not exceed/);
  });
});

describe("push awaiting", () => {
  it("accepts a valid push offer", () => {
    expect(FrameAwaitingSchema.safeParse(validPush).success).toBe(true);
  });

  it("rejects negative bonus dice", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validPush, bonusDice: -1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["bonusDice"]);
  });

  it("rejects a negative stress cost", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validPush, stressCost: -1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["stressCost"]);
  });

  it("still rejects non-integer bonus dice", () => {
    expect(FrameAwaitingSchema.safeParse({ ...validPush, bonusDice: 1.5 }).success).toBe(false);
  });
});
