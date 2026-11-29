/**
 * #1289: dice and frame counters are whole numbers. The frame's roll fields
 * and its turn reject fractions; the dice face and the turn can't be negative.
 * The total is signed (a natural 1 at -2 totals -1), and the margin stays
 * signed and optional (attacks don't expose one).
 */

import { describe, it, expect } from "vitest";
import { FrameResolutionSchema, GameFrameSchema } from "../frames.js";

const resolution = {
  tier: "partial",
  summary: "Rook slips past, but the dockhand turns",
  roll: { natural: 12, total: 13, margin: -1 },
} as const;

function withRoll(roll: Record<string, number>) {
  return FrameResolutionSchema.safeParse({ ...resolution, roll });
}

const baseFrame = {
  id: "frame-1-abc",
  sessionId: "s1",
  turn: 1,
  sceneType: "exploration",
  location: "Blackwater Wharf",
  image: { url: null, status: "none" },
  narration: "Fog rolls in off the water.",
  party: [],
} as const;

describe("FrameResolutionSchema roll", () => {
  it("accepts integer rolls, with or without a margin", () => {
    expect(withRoll({ natural: 12, total: 13, margin: -1 }).success).toBe(true);
    expect(withRoll({ natural: 12, total: 13 }).success).toBe(true);
  });

  it("accepts a zero face and a zero total", () => {
    expect(withRoll({ natural: 0, total: 0, margin: -50 }).success).toBe(true);
  });

  it("accepts a negative total (a natural 1 at -2)", () => {
    expect(withRoll({ natural: 1, total: -1, margin: -15 }).success).toBe(true);
  });

  it("rejects a fractional natural", () => {
    expect(withRoll({ natural: 3.5, total: 4 }).success).toBe(false);
  });

  it("rejects a negative natural", () => {
    expect(withRoll({ natural: -1, total: 2 }).success).toBe(false);
  });

  it("rejects a fractional total", () => {
    expect(withRoll({ natural: 3, total: 4.5 }).success).toBe(false);
    expect(withRoll({ natural: 2, total: 2.5 }).success).toBe(false);
  });

  it("rejects a fractional margin", () => {
    expect(withRoll({ natural: 3, total: 4, margin: -0.5 }).success).toBe(false);
  });
});

describe("GameFrameSchema turn", () => {
  it("accepts turn 0 and whole turns", () => {
    expect(GameFrameSchema.safeParse({ ...baseFrame, turn: 0 }).success).toBe(true);
    expect(GameFrameSchema.safeParse({ ...baseFrame, turn: 7 }).success).toBe(true);
  });

  it("rejects a fractional turn", () => {
    expect(GameFrameSchema.safeParse({ ...baseFrame, turn: 1.5 }).success).toBe(false);
  });

  it("rejects a negative turn", () => {
    expect(GameFrameSchema.safeParse({ ...baseFrame, turn: -1 }).success).toBe(false);
  });
});
