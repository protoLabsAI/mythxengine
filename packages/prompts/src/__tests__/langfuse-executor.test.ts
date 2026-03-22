import { describe, it, expect } from "vitest";
import { compileTemplate, getRawPrompt, getAvailablePrompts } from "../langfuse-executor.js";
import { PromptName } from "../generated/prompt-names.js";

describe("compileTemplate", () => {
  it("should replace single variable", () => {
    const template = "Hello {{NAME}}!";
    const result = compileTemplate(template, { NAME: "World" });
    expect(result).toBe("Hello World!");
  });

  it("should replace multiple variables", () => {
    const template = "{{GREETING}} {{NAME}}! Today is {{DAY}}.";
    const result = compileTemplate(template, {
      GREETING: "Hello",
      NAME: "User",
      DAY: "Monday",
    });
    expect(result).toBe("Hello User! Today is Monday.");
  });

  it("should replace same variable multiple times", () => {
    const template = "{{NAME}} says hello to {{NAME}}.";
    const result = compileTemplate(template, { NAME: "Alice" });
    expect(result).toBe("Alice says hello to Alice.");
  });

  it("should handle numbers and booleans", () => {
    const template = "Count: {{COUNT}}, Active: {{ACTIVE}}";
    const result = compileTemplate(template, { COUNT: 42, ACTIVE: true });
    expect(result).toBe("Count: 42, Active: true");
  });

  it("should leave unreplaced variables as-is", () => {
    const template = "Hello {{NAME}}, your ID is {{ID}}.";
    const result = compileTemplate(template, { NAME: "User" });
    expect(result).toBe("Hello User, your ID is {{ID}}.");
  });
});

describe("getAvailablePrompts", () => {
  it("should return list of prompt names", () => {
    const prompts = getAvailablePrompts();
    expect(prompts).toContain("RPG MCP World Creator System");
    expect(prompts).toContain("RPG MCP Game Master System");
    expect(prompts).toContain("RPG MCP Tone Guide");
    // Deep-agent prompts
    expect(prompts).toContain("RPG MCP Deep Agent System");
    expect(prompts).toContain("RPG MCP Combat Resolver");
    expect(prompts).toContain("RPG MCP World Generator");
    expect(prompts).toContain("RPG MCP AI Player");
    // Subagent prompts (GM Researcher removed - replaced by deterministic lookup tools)
    expect(prompts).toContain("RPG MCP Player Researcher");
    expect(prompts).toContain("RPG MCP Deep Roleplay");
    // Phase-specific prompts
    expect(prompts).toContain("RPG MCP Phase Session Selection");
    expect(prompts).toContain("RPG MCP Phase World Creation");
    expect(prompts).toContain("RPG MCP Phase Character Creation");
    expect(prompts).toContain("RPG MCP Phase Gameplay");
    expect(prompts).toContain("RPG MCP Tone Guidance");
    // World generation agent prompts
    expect(prompts).toContain("RPG MCP Content Generator");
    expect(prompts).toContain("RPG MCP World Gen Coordinator");
    // Action rendering prompt
    expect(prompts).toContain("RPG MCP Action Rendering");
    // Assist mode (AI collaboration)
    expect(prompts).toContain("RPG MCP Assist Mode");
    // Scene pacing (auto-pacing)
    expect(prompts).toContain("RPG MCP Scene Pacing");
    // Image generation prompt
    expect(prompts).toContain("RPG MCP Image Generation");
    // AI player response and player interaction guidelines
    expect(prompts).toContain("RPG MCP AI Player Response");
    expect(prompts).toContain("RPG MCP Player Interaction");
    // Engine-driven flows
    expect(prompts).toContain("RPG MCP Engine Flows");
    // Auto-mode and companion intelligence
    expect(prompts).toContain("RPG MCP Auto Mode");
    expect(prompts).toContain("RPG MCP Companion Intelligence");
    expect(prompts.length).toBe(28);
  });
});

describe("getRawPrompt", () => {
  it("should load world creator system prompt", async () => {
    const prompt = await getRawPrompt(PromptName.WorldCreatorSystem);
    expect(prompt).toContain("World Creator");
    expect(prompt).toContain("{{SESSION_ID}}");
    expect(prompt).toContain("{{CAMPAIGN_SEED}}");
  });

  it("should load game master system prompt", async () => {
    const prompt = await getRawPrompt(PromptName.GameMasterSystem);
    expect(prompt).toContain("Game Master");
    expect(prompt).toContain("{{SESSION_ID}}");
    expect(prompt).toContain("{{PLAYER_CHARACTER}}");
  });

  it("should load tone guide", async () => {
    const prompt = await getRawPrompt(PromptName.ToneGuide);
    expect(prompt).toContain("Tone Guide");
    expect(prompt).toContain("Vocabulary");
    expect(prompt).toContain("{{TONE}}");
  });

  it("should throw for unknown prompt", async () => {
    await expect(getRawPrompt("Unknown Prompt")).rejects.toThrow("No local fallback");
  });
});

describe("PromptName enum", () => {
  it("should have expected values", () => {
    expect(PromptName.WorldCreatorSystem).toBe("RPG MCP World Creator System");
    expect(PromptName.GameMasterSystem).toBe("RPG MCP Game Master System");
    expect(PromptName.ActionResolution).toBe("RPG MCP Action Resolution");
    expect(PromptName.CombatNarration).toBe("RPG MCP Combat Narration");
    expect(PromptName.SeedReview).toBe("RPG MCP Seed Review");
    expect(PromptName.ToneGuide).toBe("RPG MCP Tone Guide");
  });
});
