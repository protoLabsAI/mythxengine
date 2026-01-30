/**
 * Tests for World Generator subagent
 */

import { describe, it, expect } from "vitest";
import { WorldGenInputSchema, stateToOutput } from "../subagents/world-gen.js";

describe("World Generator", () => {
  describe("WorldGenInputSchema", () => {
    it("should validate minimal input", () => {
      const input = {
        sessionId: "test-session",
        campaignSeed: "A dark fantasy world ruled by vampire lords",
      };

      const result = WorldGenInputSchema.parse(input);
      expect(result.sessionId).toBe("test-session");
      expect(result.campaignSeed).toBe("A dark fantasy world ruled by vampire lords");
      expect(result.tier).toBe("medium"); // default
    });

    it("should validate full input", () => {
      const input = {
        sessionId: "test-session",
        campaignSeed: "A dark fantasy world ruled by vampire lords",
        tier: "large" as const,
        packId: "vampire-world-1",
      };

      const result = WorldGenInputSchema.parse(input);
      expect(result.tier).toBe("large");
      expect(result.packId).toBe("vampire-world-1");
    });

    it("should validate all tier values", () => {
      for (const tier of ["small", "medium", "large"] as const) {
        const result = WorldGenInputSchema.parse({
          sessionId: "test",
          campaignSeed: "test",
          tier,
        });
        expect(result.tier).toBe(tier);
      }
    });

    it("should reject invalid tier", () => {
      expect(() =>
        WorldGenInputSchema.parse({
          sessionId: "test",
          campaignSeed: "test",
          tier: "huge",
        })
      ).toThrow();
    });
  });

  describe("stateToOutput", () => {
    it("should handle successful generation", () => {
      const state = {
        sessionId: "test",
        campaignSeed: "test",
        tier: "medium" as const,
        packId: "test-pack",
        worldSeed: {
          name: "Test World",
          description: "A test world",
          tone: "dark fantasy",
          themes: ["magic", "danger"],
          settings: {},
        },
        archetypes: [{ id: "warrior" }, { id: "mage" }],
        locations: [{ id: "castle" }, { id: "forest" }],
        npcs: [{ id: "king" }],
        monsters: [{ id: "dragon" }],
        items: [{ id: "sword" }, { id: "shield" }],
        encounters: [{ id: "ambush" }],
        situations: [{ id: "war" }],
        generatorsCompleted: [
          "archetypes",
          "locations",
          "npcs",
          "monsters",
          "items",
          "encounters",
          "situations",
        ],
        errors: [],
        worldPack: { id: "test-pack" },
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(true);
      expect(output.packId).toBe("test-pack");
      expect(output.stats.archetypes).toBe(2);
      expect(output.stats.locations).toBe(2);
      expect(output.stats.npcs).toBe(1);
      expect(output.stats.monsters).toBe(1);
      expect(output.stats.items).toBe(2);
      expect(output.stats.encounters).toBe(1);
      expect(output.stats.situations).toBe(1);
      expect(output.errors).toHaveLength(0);
    });

    it("should handle partial generation with errors", () => {
      const state = {
        sessionId: "test",
        campaignSeed: "test",
        tier: "small" as const,
        packId: "test-pack",
        worldSeed: {
          name: "Test World",
          description: "A test world",
          tone: "dark fantasy",
          themes: ["magic"],
          settings: {},
        },
        archetypes: [{ id: "warrior" }],
        locations: [],
        npcs: [],
        monsters: [],
        items: [],
        encounters: [],
        situations: [],
        generatorsCompleted: ["archetypes"],
        errors: ["locations: Generation failed - timeout"],
        worldPack: null,
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(false);
      expect(output.stats.archetypes).toBe(1);
      expect(output.stats.locations).toBe(0);
      expect(output.errors).toHaveLength(1);
      expect(output.errors[0]).toContain("locations");
    });

    it("should handle no world seed error", () => {
      const state = {
        sessionId: "test",
        campaignSeed: "test",
        tier: "medium" as const,
        packId: "test-pack",
        worldSeed: null,
        archetypes: [],
        locations: [],
        npcs: [],
        monsters: [],
        items: [],
        encounters: [],
        situations: [],
        generatorsCompleted: [],
        errors: ["Failed to generate world seed"],
        worldPack: null,
      };

      const output = stateToOutput(state);
      expect(output.success).toBe(false);
      expect(output.errors).toContain("Failed to generate world seed");
    });
  });
});
