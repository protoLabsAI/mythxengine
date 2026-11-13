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

  it("should treat a key's metacharacters literally (A.B matches {{A.B}} not {{AxB}})", () => {
    const template = "dot {{A.B}} and other {{AxB}}";
    const result = compileTemplate(template, { "A.B": "HIT" });
    expect(result).toBe("dot HIT and other {{AxB}}");
  });

  it("should not throw on keys with regex metacharacters and replace them", () => {
    const template = "plus {{X+}} paren {{G(1)}}";
    expect(() => compileTemplate(template, { "X+": "ONE", "G(1)": "TWO" })).not.toThrow();
    const result = compileTemplate(template, { "X+": "ONE", "G(1)": "TWO" });
    expect(result).toBe("plus ONE paren TWO");
  });

  it("should insert a value containing replacement patterns literally", () => {
    const template = "Value is {{NAME}}";
    const result = compileTemplate(template, { NAME: "$& and $1" });
    expect(result).toBe("Value is $& and $1");
  });
});

describe("getAvailablePrompts", () => {
  // The exact surviving set after the handoff 038 §6 cleanup removed the
  // retired chat-era deep-agent prompts (nothing loads them after #903;
  // the frame loop is the only GM turn path, #863 §10.5). Asserting the
  // full set — rather than listing the removed names — keeps the deleted
  // display names out of the tree while still catching any regression
  // that re-adds one (the length / set-equality check would break).
  const SURVIVING_PROMPTS = [
    "RPG MCP World Creator System",
    "RPG MCP Seed Review",
    "RPG MCP Game Master System",
    "RPG MCP Action Resolution",
    "RPG MCP Combat Narration",
    "RPG MCP Tone Guide",
    "RPG MCP World Generator",
    "RPG MCP World Gen Coordinator",
    "RPG MCP Phase Session Selection",
    "RPG MCP Tone Guidance",
    "RPG MCP Auto Mode",
    "RPG MCP Frame GM",
  ];

  it("exposes exactly the surviving prompt set", () => {
    const prompts = getAvailablePrompts();
    expect(prompts.length).toBe(SURVIVING_PROMPTS.length);
    expect([...prompts].sort()).toEqual([...SURVIVING_PROMPTS].sort());
  });

  it("enumerates the same set via the generated PromptName enum", () => {
    expect(Object.values(PromptName).sort()).toEqual([...SURVIVING_PROMPTS].sort());
  });

  it("every advertised prompt resolves to an on-disk raw file", async () => {
    // Guards the invariant that FILE_MAP never points at a deleted .md —
    // a dangling path would throw here instead of at runtime.
    const prompts = getAvailablePrompts();
    for (const name of prompts) {
      const body = await getRawPrompt(name);
      expect(body.length).toBeGreaterThan(0);
    }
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
