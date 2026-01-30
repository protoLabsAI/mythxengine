/**
 * Tests for LLM subagent factory functions
 */

import { describe, it, expect } from "vitest";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import {
  createGmResearcherSubagent,
  createPlayerResearcherSubagent,
  createDeepRoleplaySubagent,
  createAiPlayerSubagent,
  filterToolsByName,
  GM_RESEARCHER_TOOLS,
  PLAYER_RESEARCHER_TOOLS,
  DEEP_ROLEPLAY_TOOLS,
  AI_PLAYER_TOOLS,
  type RPGSubAgent,
} from "../subagents/llm-subagents.js";

// Create mock tools for testing
function createMockTool(name: string): DynamicStructuredTool {
  return new DynamicStructuredTool({
    name,
    description: `Mock tool: ${name}`,
    schema: z.object({}),
    func: async () => "mock result",
  });
}

function createMockTools(names: readonly string[]): DynamicStructuredTool[] {
  return names.map((name) => createMockTool(name));
}

describe("LLM Subagent Factories", () => {
  describe("Tool Name Constants", () => {
    it("GM_RESEARCHER_TOOLS should contain expected tools", () => {
      expect(GM_RESEARCHER_TOOLS).toContain("get_location");
      expect(GM_RESEARCHER_TOOLS).toContain("get_npc");
      expect(GM_RESEARCHER_TOOLS).toContain("get_monster");
      expect(GM_RESEARCHER_TOOLS).toContain("get_situation");
      expect(GM_RESEARCHER_TOOLS).toContain("get_unrevealed_clues");
    });

    it("PLAYER_RESEARCHER_TOOLS should NOT contain secret tools", () => {
      expect(PLAYER_RESEARCHER_TOOLS).not.toContain("get_unrevealed_clues");
      expect(PLAYER_RESEARCHER_TOOLS).not.toContain("get_situation");
    });

    it("PLAYER_RESEARCHER_TOOLS should contain player-safe tools", () => {
      expect(PLAYER_RESEARCHER_TOOLS).toContain("get_discovered_leads");
      expect(PLAYER_RESEARCHER_TOOLS).toContain("get_relationship");
    });

    it("DEEP_ROLEPLAY_TOOLS should contain roleplay-relevant tools", () => {
      expect(DEEP_ROLEPLAY_TOOLS).toContain("get_npc");
      expect(DEEP_ROLEPLAY_TOOLS).toContain("get_relationship");
      expect(DEEP_ROLEPLAY_TOOLS).toContain("personalize_content");
    });

    it("AI_PLAYER_TOOLS should contain character action tools", () => {
      expect(AI_PLAYER_TOOLS).toContain("get_character");
      expect(AI_PLAYER_TOOLS).toContain("roll_dice");
      expect(AI_PLAYER_TOOLS).toContain("roll_test");
    });
  });

  describe("filterToolsByName", () => {
    it("should filter tools to only allowed names", () => {
      const allTools = createMockTools([
        "get_location",
        "get_npc",
        "attack",
        "roll_dice",
      ]);
      const filtered = filterToolsByName(allTools, ["get_location", "get_npc"]);

      expect(filtered).toHaveLength(2);
      expect(filtered.map((t) => t.name)).toEqual(["get_location", "get_npc"]);
    });

    it("should return empty array if no tools match", () => {
      const tools = createMockTools(["tool1", "tool2"]);
      const filtered = filterToolsByName(tools, ["nonexistent"]);
      expect(filtered).toHaveLength(0);
    });
  });

  describe("createGmResearcherSubagent", () => {
    it("should create a valid RPGSubAgent", async () => {
      const tools = createMockTools(GM_RESEARCHER_TOOLS);
      const subagent = await createGmResearcherSubagent(tools);

      expect(subagent.name).toBe("gm-researcher");
      expect(subagent.description).toBeTruthy();
      expect(subagent.systemPrompt).toBeTruthy();
      expect(subagent.tools).toBe(tools);
      expect(subagent.model).toBe("anthropic:claude-haiku-4-5-latest");
    });

    it("should have system prompt about GM reference", async () => {
      const subagent = await createGmResearcherSubagent([]);
      expect(subagent.systemPrompt).toContain("Game Master");
      expect(subagent.systemPrompt.toLowerCase()).toContain("secret");
    });
  });

  describe("createPlayerResearcherSubagent", () => {
    it("should create a valid RPGSubAgent", async () => {
      const tools = createMockTools(PLAYER_RESEARCHER_TOOLS);
      const subagent = await createPlayerResearcherSubagent(tools);

      expect(subagent.name).toBe("player-researcher");
      expect(subagent.description).toBeTruthy();
      expect(subagent.systemPrompt).toBeTruthy();
      expect(subagent.tools).toBe(tools);
      expect(subagent.model).toBe("anthropic:claude-haiku-4-5-latest");
    });

    it("should have system prompt about not revealing secrets", async () => {
      const subagent = await createPlayerResearcherSubagent([]);
      expect(subagent.systemPrompt).toContain("NEVER reveal");
      expect(subagent.systemPrompt.toLowerCase()).toContain("secret");
    });
  });

  describe("createDeepRoleplaySubagent", () => {
    it("should create a valid RPGSubAgent", async () => {
      const tools = createMockTools(DEEP_ROLEPLAY_TOOLS);
      const subagent = await createDeepRoleplaySubagent(tools);

      expect(subagent.name).toBe("deep-roleplay");
      expect(subagent.description).toBeTruthy();
      expect(subagent.systemPrompt).toBeTruthy();
      expect(subagent.tools).toBe(tools);
      // Uses Sonnet for dramatic performance
      expect(subagent.model).toBe("anthropic:claude-sonnet-4-5-latest");
    });

    it("should have system prompt about method acting", async () => {
      const subagent = await createDeepRoleplaySubagent([]);
      expect(subagent.systemPrompt).toContain("method actor");
      expect(subagent.systemPrompt.toLowerCase()).toContain("character");
    });
  });

  describe("createAiPlayerSubagent", () => {
    it("should create a valid RPGSubAgent", async () => {
      const tools = createMockTools(AI_PLAYER_TOOLS);
      const subagent = await createAiPlayerSubagent(tools);

      expect(subagent.name).toBe("ai-player");
      expect(subagent.description).toBeTruthy();
      expect(subagent.systemPrompt).toBeTruthy();
      expect(subagent.tools).toBe(tools);
      // Uses Sonnet for character decisions
      expect(subagent.model).toBe("anthropic:claude-sonnet-4-5-latest");
    });

    it("should have system prompt about staying in character", async () => {
      const subagent = await createAiPlayerSubagent([]);
      // Check for key concepts from the prompt
      expect(subagent.systemPrompt.toLowerCase()).toContain("character");
      expect(subagent.systemPrompt.toLowerCase()).toContain("decision");
    });
  });

  describe("RPGSubAgent type", () => {
    it("should conform to SubAgent interface with required tools", async () => {
      const tools = createMockTools(["tool1", "tool2"]);
      const subagent: RPGSubAgent = await createGmResearcherSubagent(tools);

      // RPGSubAgent requires tools (not optional like SubAgent)
      expect(subagent.tools).toBeDefined();
      expect(Array.isArray(subagent.tools)).toBe(true);
    });
  });
});
