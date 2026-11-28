/**
 * #1224: the snapshot schemas reject fractional game time and stress counts,
 * so the tools that write them refuse fractional input at the source.
 */

import { describe, it, expect } from "vitest";
import { SetTimeInputSchema } from "../time/set-time.js";
import { AdvanceTimeInputSchema } from "../time/advance-time.js";
import { CreateCharacterInputSchema } from "../characters/create-character.js";

describe("set_time input", () => {
  it("accepts whole day/hour/minute", () => {
    expect(SetTimeInputSchema.safeParse({ sessionId: "s1", day: 2, hour: 6, minute: 30 }).success).toBe(
      true
    );
  });

  for (const field of ["day", "hour", "minute"] as const) {
    it(`rejects fractional ${field}`, () => {
      expect(SetTimeInputSchema.safeParse({ sessionId: "s1", [field]: 1.5 }).success).toBe(false);
    });
  }
});

describe("advance_time input", () => {
  it("accepts whole minutes", () => {
    expect(AdvanceTimeInputSchema.safeParse({ sessionId: "s1", minutes: 15 }).success).toBe(true);
  });

  it("rejects fractional minutes", () => {
    expect(AdvanceTimeInputSchema.safeParse({ sessionId: "s1", minutes: 1.5 }).success).toBe(false);
  });
});

describe("create_character maxStress", () => {
  const base = { sessionId: "s1", name: "Rook" };

  it("accepts a whole maxStress", () => {
    expect(CreateCharacterInputSchema.safeParse({ ...base, maxStress: 6 }).success).toBe(true);
  });

  it("rejects a fractional maxStress", () => {
    expect(CreateCharacterInputSchema.safeParse({ ...base, maxStress: 6.5 }).success).toBe(false);
  });
});
