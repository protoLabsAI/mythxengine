/**
 * #1228: recover_stress refuses fractional and negative bonuses, which would
 * store a stress.current the character snapshot rejects.
 */

import { describe, it, expect } from "vitest";
import { RecoverStressInputSchema } from "../stress/recover-stress.js";

const base = { sessionId: "s1", characterId: "rook", restType: "short" as const };

describe("recover_stress bonuses", () => {
  it("accepts no bonus", () => {
    expect(RecoverStressInputSchema.safeParse(base).success).toBe(true);
  });

  for (const bonuses of [0, 2]) {
    it(`accepts bonuses: ${bonuses}`, () => {
      expect(RecoverStressInputSchema.safeParse({ ...base, bonuses }).success).toBe(true);
    });
  }

  for (const bonuses of [0.5, -1]) {
    it(`rejects bonuses: ${bonuses}`, () => {
      expect(RecoverStressInputSchema.safeParse({ ...base, bonuses }).success).toBe(false);
    });
  }
});
