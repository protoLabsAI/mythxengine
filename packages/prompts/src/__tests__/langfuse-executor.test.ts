import { describe, it, expect, vi, afterEach } from "vitest";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { Langfuse } from "langfuse";
import {
  compileTemplate,
  executeTrackedPrompt,
  getRawPrompt,
  getAvailablePrompts,
} from "../langfuse-executor.js";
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

  it("should insert a value containing another key's placeholder verbatim (single pass)", () => {
    const result = compileTemplate("{{A}} {{B}}", { A: "{{B}}", B: "x" });
    expect(result).toBe("{{B}} x");
  });

  describe("{{#if}} conditionals", () => {
    it("keeps a block whose variable is truthy and drops its markers", () => {
      const template = "a\n{{#if SHOW}}\nkept\n{{/if}}\nb";
      const result = compileTemplate(template, { SHOW: true });
      expect(result).toContain("kept");
      expect(result).not.toContain("{{#if");
      expect(result).not.toContain("{{/if}}");
    });

    it("drops a block whose variable is falsy", () => {
      const template = "a\n{{#if SHOW}}\ngone\n{{/if}}\nb";
      const result = compileTemplate(template, { SHOW: false });
      expect(result).not.toContain("gone");
      expect(result).not.toContain("{{#if");
    });

    it("treats a missing variable as falsy and drops the block", () => {
      const template = "a\n{{#if SHOW}}\ngone\n{{/if}}\nb";
      const result = compileTemplate(template, {});
      expect(result).not.toContain("gone");
    });

    it("keeps exactly one of a run of sibling blocks (non-greedy)", () => {
      const template =
        "{{#if A}}\nalpha\n{{/if}}\n{{#if B}}\nbeta\n{{/if}}\n{{#if C}}\ngamma\n{{/if}}";
      const result = compileTemplate(template, { A: false, B: true, C: false });
      expect(result).toContain("beta");
      expect(result).not.toContain("alpha");
      expect(result).not.toContain("gamma");
    });

    it("collapses the blank-line runs left where inactive blocks were removed", () => {
      const template = "head\n\n{{#if A}}\nalpha\n{{/if}}\n\n{{#if B}}\nbeta\n{{/if}}\n\ntail";
      const result = compileTemplate(template, { A: false, B: true });
      expect(result).not.toMatch(/\n{3,}/);
      expect(result).toContain("beta");
    });

    it("substitutes variables inside a kept block", () => {
      const template = "{{#if SHOW}}\nHello {{NAME}}\n{{/if}}";
      const result = compileTemplate(template, { SHOW: true, NAME: "World" });
      expect(result).toContain("Hello World");
    });

    it("leaves a template with no conditionals byte-identical", () => {
      const template = "plain {{NAME}} text with no conditionals";
      const result = compileTemplate(template, { NAME: "X" });
      expect(result).toBe("plain X text with no conditionals");
    });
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

describe("executeTrackedPrompt flush handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeClient(flushError: Error): Langfuse {
    const trace = { generation: vi.fn(), update: vi.fn() };
    const client = {
      trace: vi.fn(() => trace),
      flushAsync: vi.fn(() => Promise.reject(flushError)),
    };
    return client as unknown as Langfuse;
  }

  function makeModel(invoke: () => Promise<{ content: string }>): BaseChatModel {
    return { name: "fake-model", invoke: vi.fn(invoke) } as unknown as BaseChatModel;
  }

  const promptName = getAvailablePrompts()[0];

  it("rethrows the model error when flush also fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const modelError = new Error("model failed");
    const client = makeClient(new Error("flush failed"));

    await expect(
      executeTrackedPrompt({
        promptName,
        variables: {},
        model: makeModel(() => Promise.reject(modelError)),
        langfuseClient: client,
        useLocalFallback: true,
      })
    ).rejects.toBe(modelError);
    expect(client.flushAsync).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("flush failed"));
  });

  it("returns the model result when flush fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = makeClient(new Error("flush failed"));

    const result = await executeTrackedPrompt({
      promptName,
      variables: {},
      model: makeModel(() => Promise.resolve({ content: "model output" })),
      langfuseClient: client,
      useLocalFallback: true,
    });

    expect(result).toBe("model output");
    expect(client.flushAsync).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("flush failed"));
  });
});

describe("MYTHX_PROMPTS_DIR", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rebases every prompt path onto the override (packaged desktop server)", async () => {
    const { resolvePromptPath } = await import("../langfuse-executor.js");
    vi.stubEnv("MYTHX_PROMPTS_DIR", "/staged/server/packages/prompts/dist/raw");
    expect(resolvePromptPath(PromptName.FrameGm)).toBe(
      "/staged/server/packages/prompts/dist/raw/frame/gm.md"
    );
  });

  it("loads prompts from the override when the build tree is gone", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), "mythx-prompts-"));
    mkdirSync(join(dir, "frame"));
    writeFileSync(join(dir, "frame", "gm.md"), "# staged frame gm");
    vi.stubEnv("MYTHX_PROMPTS_DIR", dir);
    expect(await getRawPrompt(PromptName.FrameGm)).toBe("# staged frame gm");
  });

  it("uses the module-relative path when unset", async () => {
    const { resolvePromptPath } = await import("../langfuse-executor.js");
    vi.stubEnv("MYTHX_PROMPTS_DIR", "");
    expect(resolvePromptPath(PromptName.FrameGm)).toMatch(/raw\/frame\/gm\.md$/);
  });
});
