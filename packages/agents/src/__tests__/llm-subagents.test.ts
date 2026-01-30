/**
 * Tests for LLM subagent configurations
 */

import { describe, it, expect } from "vitest";
import {
  gmResearcherConfig,
  playerResearcherConfig,
  deepRoleplayConfig,
  aiPlayerConfig,
  allSubagentConfigs,
  getSubagentConfig,
  listSubagentNames,
  GmResearcherInputSchema,
  PlayerResearcherInputSchema,
  DeepRoleplayInputSchema,
  AiPlayerInputSchema,
} from "../subagents/llm-subagents.js";

describe("LLM Subagent Configs", () => {
  describe("allSubagentConfigs", () => {
    it("should contain all expected subagents", () => {
      expect(allSubagentConfigs).toHaveLength(4);
      const names = allSubagentConfigs.map((c) => c.name);
      expect(names).toContain("gm-researcher");
      expect(names).toContain("player-researcher");
      expect(names).toContain("deep-roleplay");
      expect(names).toContain("ai-player");
    });

    it("should have valid configurations for all subagents", () => {
      for (const config of allSubagentConfigs) {
        expect(config.name).toBeTruthy();
        expect(config.description).toBeTruthy();
        expect(config.role).toBeTruthy();
        expect(config.systemPrompt).toBeTruthy();
        expect(config.toolNames).toBeInstanceOf(Array);
        expect(typeof config.canSeeSecrets).toBe("boolean");
        expect(config.inputSchema).toBeDefined();
      }
    });
  });

  describe("gmResearcherConfig", () => {
    it("should have correct properties", () => {
      expect(gmResearcherConfig.name).toBe("gm-researcher");
      expect(gmResearcherConfig.role).toBe("gm-researcher");
      expect(gmResearcherConfig.canSeeSecrets).toBe(true);
    });

    it("should have appropriate tools", () => {
      expect(gmResearcherConfig.toolNames).toContain("get_location");
      expect(gmResearcherConfig.toolNames).toContain("get_npc");
      expect(gmResearcherConfig.toolNames).toContain("get_unrevealed_clues");
    });

    it("should validate input schema", () => {
      const input = { query: "What is the tavern keeper hiding?" };
      const result = GmResearcherInputSchema.parse(input);
      expect(result.query).toBe("What is the tavern keeper hiding?");
    });
  });

  describe("playerResearcherConfig", () => {
    it("should have correct properties", () => {
      expect(playerResearcherConfig.name).toBe("player-researcher");
      expect(playerResearcherConfig.role).toBe("player-researcher");
      expect(playerResearcherConfig.canSeeSecrets).toBe(false);
    });

    it("should NOT have secret-revealing tools", () => {
      expect(playerResearcherConfig.toolNames).not.toContain("get_unrevealed_clues");
      expect(playerResearcherConfig.toolNames).not.toContain("get_situation");
    });

    it("should have player-safe tools", () => {
      expect(playerResearcherConfig.toolNames).toContain("get_discovered_leads");
      expect(playerResearcherConfig.toolNames).toContain("get_relationship");
    });

    it("should validate input schema", () => {
      const input = { query: "What do I know about this location?" };
      const result = PlayerResearcherInputSchema.parse(input);
      expect(result.query).toBe("What do I know about this location?");
    });
  });

  describe("deepRoleplayConfig", () => {
    it("should have correct properties", () => {
      expect(deepRoleplayConfig.name).toBe("deep-roleplay");
      expect(deepRoleplayConfig.role).toBe("deep-roleplay");
      expect(deepRoleplayConfig.canSeeSecrets).toBe(true); // Needs secrets for authentic portrayal
    });

    it("should validate input schema", () => {
      const input = {
        npcId: "villain-1",
        scene: "The throne room confrontation",
        playerAction: "I demand to know why you betrayed us!",
      };
      const result = DeepRoleplayInputSchema.parse(input);
      expect(result.npcId).toBe("villain-1");
      expect(result.scene).toBe("The throne room confrontation");
    });

    it("should have system prompt about method acting", () => {
      expect(deepRoleplayConfig.systemPrompt).toContain("method actor");
      expect(deepRoleplayConfig.systemPrompt).toContain("character");
    });
  });

  describe("aiPlayerConfig", () => {
    it("should have correct properties", () => {
      expect(aiPlayerConfig.name).toBe("ai-player");
      expect(aiPlayerConfig.role).toBe("ai-player");
      expect(aiPlayerConfig.canSeeSecrets).toBe(false); // No metagaming
    });

    it("should validate input schema", () => {
      const input = {
        playerId: "ai-1",
        characterId: "mira",
        situation: "Guards approaching the city gate",
        sessionId: "test-session",
      };
      const result = AiPlayerInputSchema.parse(input);
      expect(result.playerId).toBe("ai-1");
      expect(result.characterId).toBe("mira");
      expect(result.combatActive).toBeUndefined();
    });

    it("should validate combat input", () => {
      const input = {
        playerId: "ai-1",
        characterId: "mira",
        situation: "Combat with goblins",
        combatActive: true,
        partyGoal: "Protect the villagers",
        sessionId: "test-session",
      };
      const result = AiPlayerInputSchema.parse(input);
      expect(result.combatActive).toBe(true);
      expect(result.partyGoal).toBe("Protect the villagers");
    });

    it("should have system prompt about staying in character", () => {
      expect(aiPlayerConfig.systemPrompt).toContain("AS the character");
      expect(aiPlayerConfig.systemPrompt).toContain("metagame");
    });
  });

  describe("getSubagentConfig", () => {
    it("should return config for valid name", () => {
      const config = getSubagentConfig("gm-researcher");
      expect(config).toBe(gmResearcherConfig);
    });

    it("should return undefined for invalid name", () => {
      const config = getSubagentConfig("nonexistent");
      expect(config).toBeUndefined();
    });
  });

  describe("listSubagentNames", () => {
    it("should return all subagent names", () => {
      const names = listSubagentNames();
      expect(names).toEqual([
        "gm-researcher",
        "player-researcher",
        "deep-roleplay",
        "ai-player",
      ]);
    });
  });
});
