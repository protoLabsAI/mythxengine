/**
 * Tests for LLM subagent factory functions
 */

import { describe, it, expect, beforeEach } from "vitest";
import { resetConfigCache } from "../config/llm-config-schema.js";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import {
  createPlayerResearcherSubagent,
  createDeepRoleplaySubagent,
  createAiPlayerSubagent,
  filterToolsByName,
  PLAYER_RESEARCHER_TOOLS,
  DEEP_ROLEPLAY_TOOLS,
  AI_PLAYER_TOOLS,
  COORDINATOR_TOOLS,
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
  beforeEach(() => {
    resetConfigCache();
  });

  describe("Tool Name Constants", () => {
    // NOTE: Many tools are still in MCP server and not yet migrated to shared tools.
    // These tests verify what's currently available. Update as tools are migrated.
    // GM Researcher removed - use quick_research/batch_lookup tools instead.

    it("COORDINATOR_TOOLS should include deterministic lookup tools", () => {
      expect(COORDINATOR_TOOLS).toContain("quick_research");
      expect(COORDINATOR_TOOLS).toContain("batch_lookup");
    });

    it("Subagent tools should NOT include coordinator-only lookup tools", () => {
      // These tools are coordinator-only (deterministic, no LLM)
      const coordinatorOnlyTools = ["quick_research", "batch_lookup"];

      for (const tool of coordinatorOnlyTools) {
        expect(PLAYER_RESEARCHER_TOOLS).not.toContain(tool);
        expect(DEEP_ROLEPLAY_TOOLS).not.toContain(tool);
        expect(AI_PLAYER_TOOLS).not.toContain(tool);
      }
    });

    it("PLAYER_RESEARCHER_TOOLS should NOT contain secret tools", () => {
      // These should never be in player tools (even when migrated)
      expect(PLAYER_RESEARCHER_TOOLS).not.toContain("get_unrevealed_clues");
      expect(PLAYER_RESEARCHER_TOOLS).not.toContain("get_situation");
    });

    it("PLAYER_RESEARCHER_TOOLS should contain available player-safe tools", () => {
      expect(PLAYER_RESEARCHER_TOOLS).toContain("load_world_summary");
      // TODO: Add when migrated:
      // expect(PLAYER_RESEARCHER_TOOLS).toContain("get_discovered_leads");
    });

    it("DEEP_ROLEPLAY_TOOLS should contain available tools", () => {
      expect(DEEP_ROLEPLAY_TOOLS).toContain("load_world_summary");
      // TODO: Add when migrated:
      // expect(DEEP_ROLEPLAY_TOOLS).toContain("get_npc");
    });

    it("AI_PLAYER_TOOLS should contain available dice tools", () => {
      expect(AI_PLAYER_TOOLS).toContain("roll_dice");
      expect(AI_PLAYER_TOOLS).toContain("roll_test");
      // TODO: Add when migrated:
      // expect(AI_PLAYER_TOOLS).toContain("get_character");
    });
  });

  describe("filterToolsByName", () => {
    it("should filter tools to only allowed names", () => {
      const allTools = createMockTools(["get_location", "get_npc", "attack", "roll_dice"]);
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

  describe("createPlayerResearcherSubagent", () => {
    it("should create a valid RPGSubAgent", async () => {
      const tools = createMockTools(PLAYER_RESEARCHER_TOOLS);
      const subagent = await createPlayerResearcherSubagent(tools);

      expect(subagent.name).toBe("player-researcher");
      expect(subagent.description).toBeTruthy();
      expect(subagent.systemPrompt).toBeTruthy();
      expect(subagent.tools).toBe(tools);
      expect(subagent.model).toMatch(/^(anthropic|openai):/);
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
      expect(subagent.model).toMatch(/^(anthropic|openai):/);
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
      expect(subagent.model).toMatch(/^(anthropic|openai):/);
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
      const subagent: RPGSubAgent = await createDeepRoleplaySubagent(tools);

      // RPGSubAgent requires tools (not optional like SubAgent)
      expect(subagent.tools).toBeDefined();
      expect(Array.isArray(subagent.tools)).toBe(true);
    });
  });
});
