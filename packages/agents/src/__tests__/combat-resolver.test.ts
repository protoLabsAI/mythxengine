/**
 * Tests for Combat Resolver subagent
 */

import { describe, it, expect } from "vitest";
import {
  CombatResolverInputSchema,
  stateToOutput,
} from "../subagents/combat-resolver.js";

describe("Combat Resolver", () => {
  describe("CombatResolverInputSchema", () => {
    it("should validate minimal input", () => {
      const input = {
        sessionId: "test-session",
        attackerId: "player-1",
        defenderId: "goblin-1",
      };

      const result = CombatResolverInputSchema.parse(input);
      expect(result.sessionId).toBe("test-session");
      expect(result.attackerId).toBe("player-1");
      expect(result.defenderId).toBe("goblin-1");
      expect(result.weaponIndex).toBe(0); // default
      expect(result.damageType).toBe("physical"); // default
    });

    it("should validate full input", () => {
      const input = {
        sessionId: "test-session",
        attackerId: "player-1",
        defenderId: "goblin-1",
        weaponIndex: 1,
        advantageSources: ["flanking"],
        disadvantageSources: ["darkness"],
        damageType: "fire",
      };

      const result = CombatResolverInputSchema.parse(input);
      expect(result.weaponIndex).toBe(1);
      expect(result.advantageSources).toEqual(["flanking"]);
      expect(result.disadvantageSources).toEqual(["darkness"]);
      expect(result.damageType).toBe("fire");
    });

    it("should reject invalid input", () => {
      expect(() =>
        CombatResolverInputSchema.parse({
          attackerId: "player-1",
          defenderId: "goblin-1",
          // missing sessionId
        })
      ).toThrow();
    });
  });

  describe("stateToOutput", () => {
    it("should handle error state", () => {
      const state = {
        sessionId: "test",
        attackerId: "a",
        defenderId: "d",
        weaponIndex: 0,
        advantageSources: [] as string[],
        disadvantageSources: [] as string[],
        damageType: "physical",
        session: null,
        attacker: null,
        defender: null,
        weapon: null,
        rng: null,
        attackResult: null,
        defenderHpBefore: 0,
        defenderHpAfter: 0,
        isDead: false,
        deathChoice: null,
        error: "Session not found",
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(false);
      expect(output.error).toBe("Session not found");
      expect(output.hit).toBe(false);
    });

    it("should handle successful hit", () => {
      const state = {
        sessionId: "test",
        attackerId: "a",
        defenderId: "d",
        weaponIndex: 0,
        advantageSources: [] as string[],
        disadvantageSources: [] as string[],
        damageType: "physical",
        session: null,
        attacker: null,
        defender: null,
        weapon: null,
        rng: null,
        attackResult: {
          hit: true,
          roll: { natural: 15, total: 18, rolls: [15], modifier: 3, expression: "d20" },
          damage: 8,
          defenderHpRemaining: 4,
          advantageState: "normal" as const,
        },
        defenderHpBefore: 12,
        defenderHpAfter: 4,
        isDead: false,
        deathChoice: null,
        error: null,
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(true);
      expect(output.hit).toBe(true);
      expect(output.damage).toBe(8);
      expect(output.defenderHpBefore).toBe(12);
      expect(output.defenderHpAfter).toBe(4);
      expect(output.isDead).toBe(false);
    });

    it("should handle miss", () => {
      const state = {
        sessionId: "test",
        attackerId: "a",
        defenderId: "d",
        weaponIndex: 0,
        advantageSources: [] as string[],
        disadvantageSources: [] as string[],
        damageType: "physical",
        session: null,
        attacker: null,
        defender: null,
        weapon: null,
        rng: null,
        attackResult: {
          hit: false,
          roll: { natural: 5, total: 8, rolls: [5], modifier: 3, expression: "d20" },
          advantageState: "normal" as const,
        },
        defenderHpBefore: 12,
        defenderHpAfter: 12,
        isDead: false,
        deathChoice: null,
        error: null,
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(true);
      expect(output.hit).toBe(false);
      expect(output.damage).toBeUndefined();
      expect(output.defenderHpAfter).toBe(12);
    });

    it("should handle critical hit", () => {
      const state = {
        sessionId: "test",
        attackerId: "a",
        defenderId: "d",
        weaponIndex: 0,
        advantageSources: [] as string[],
        disadvantageSources: [] as string[],
        damageType: "physical",
        session: null,
        attacker: null,
        defender: null,
        weapon: null,
        rng: null,
        attackResult: {
          hit: true,
          roll: { natural: 20, total: 23, rolls: [20], modifier: 3, expression: "d20" },
          damage: 16,
          critical: "hit" as const,
          defenderHpRemaining: -4,
          advantageState: "normal" as const,
        },
        defenderHpBefore: 12,
        defenderHpAfter: 0,
        isDead: true,
        deathChoice: null,
        error: null,
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(true);
      expect(output.hit).toBe(true);
      expect(output.attackRoll.critical).toBe("hit");
      expect(output.isDead).toBe(true);
    });

    it("should include death choice when present", () => {
      const state = {
        sessionId: "test",
        attackerId: "a",
        defenderId: "d",
        weaponIndex: 0,
        advantageSources: [] as string[],
        disadvantageSources: [] as string[],
        damageType: "physical",
        session: null,
        attacker: null,
        defender: null,
        weapon: null,
        rng: null,
        attackResult: {
          hit: true,
          roll: { natural: 18, total: 21, rolls: [18], modifier: 3, expression: "d20" },
          damage: 15,
          defenderHpRemaining: -3,
          advantageState: "normal" as const,
        },
        defenderHpBefore: 12,
        defenderHpAfter: 0,
        isDead: true,
        deathChoice: "STABILIZE" as const,
        error: null,
      };

      const output = stateToOutput(state);
      expect(output.isDead).toBe(true);
      expect(output.deathChoice).toBe("STABILIZE");
    });
  });
});
