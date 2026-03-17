/**
 * Unit Tests: AI Provider + Tool Adapter + Active Tools
 *
 * Tests for:
 * - getAnthropicModel(): credential chain and model creation
 * - resolveApiKey(): credential resolution logic
 * - toAISDKTools(): SharedToolDefinition[] → AI SDK tool() conversion
 * - activeTools(): phase-appropriate tool subset selection
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ─── Mock AI SDK packages ─────────────────────────────────────────────────────
// vi.mock is hoisted by Vitest, so these run before any imports below.

vi.mock("ai", () => ({
  tool: vi.fn((definition: Record<string, unknown>) => ({
    ...definition,
    _type: "ai-sdk-tool",
  })),
}));

vi.mock("@ai-sdk/anthropic", () => ({
  createAnthropic: vi.fn(() =>
    vi.fn((modelId: string) => ({ _type: "anthropic-model", modelId }))
  ),
}));

vi.mock("fs", () => ({
  readFileSync: vi.fn(),
}));

// ─── Imports (after mocks are set up) ─────────────────────────────────────────

import { createAnthropic } from "@ai-sdk/anthropic";
import { tool } from "ai";
import { readFileSync } from "fs";
import { getAnthropicModel, resolveApiKey } from "../lib/ai-provider";
import { toAISDKTools } from "../lib/tool-adapter";
import { activeTools, type GamePhase } from "../lib/active-tools";
// Use re-exported types from tool-adapter (sourced from @rpg-mcp/types)
import type { SharedToolDefinition, ToolContext } from "@rpg-mcp/types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeSharedTool(name: string, schema = z.object({})): SharedToolDefinition {
  return {
    name,
    description: `Tool: ${name}`,
    inputSchema: schema,
    handler: vi.fn().mockResolvedValue({ success: true }),
  };
}

function makeToolContext(): ToolContext {
  return {
    sessions: {
      get: vi.fn(),
      getOrCreate: vi.fn(),
      save: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(),
    },
    worldPacks: {
      get: vi.fn(),
      getSummary: vi.fn(),
      save: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(),
    },
    eventBus: {
      publish: vi.fn(),
      subscribe: vi.fn(),
      psubscribe: vi.fn(),
    },
    getRules: vi.fn().mockResolvedValue({ rules: {} }),
  };
}

const readFileSyncMock = vi.mocked(readFileSync);
const createAnthropicMock = vi.mocked(createAnthropic);

// ─── resolveApiKey() ──────────────────────────────────────────────────────────

describe("resolveApiKey()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ANTHROPIC_API_KEY;
    // Default: credentials file doesn't exist
    readFileSyncMock.mockImplementation(() => {
      throw new Error("ENOENT: no such file");
    });
  });

  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("returns ANTHROPIC_API_KEY when set (priority 1)", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-env-key";
    expect(resolveApiKey()).toBe("sk-ant-env-key");
  });

  it("does not read credentials file when ANTHROPIC_API_KEY is set", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-env-key";
    resolveApiKey();
    expect(readFileSyncMock).not.toHaveBeenCalled();
  });

  it("reads CLI credentials when ANTHROPIC_API_KEY is not set (priority 2)", () => {
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockReturnValue(
      JSON.stringify({ api_key: "sk-ant-cli-key" }) as unknown as ReturnType<typeof readFileSync>
    );
    expect(resolveApiKey()).toBe("sk-ant-cli-key");
  });

  it("returns undefined when neither env var nor CLI credentials are available", () => {
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    expect(resolveApiKey()).toBeUndefined();
  });

  it("returns undefined when credentials file has no api_key field", () => {
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockReturnValue(
      JSON.stringify({ other_field: "value" }) as unknown as ReturnType<typeof readFileSync>
    );
    expect(resolveApiKey()).toBeUndefined();
  });

  it("returns undefined when credentials file contains invalid JSON", () => {
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockReturnValue("not-valid-json" as unknown as ReturnType<typeof readFileSync>);
    expect(resolveApiKey()).toBeUndefined();
  });
});

// ─── getAnthropicModel() ──────────────────────────────────────────────────────

describe("getAnthropicModel()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockImplementation(() => {
      throw new Error("ENOENT: no such file");
    });
  });

  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("returns a model object", () => {
    const mockModel = { _type: "anthropic-model", modelId: "claude-sonnet-4-6" };
    const mockProvider = vi.fn().mockReturnValue(mockModel);
    createAnthropicMock.mockReturnValue(mockProvider as unknown as ReturnType<typeof createAnthropic>);

    const model = getAnthropicModel();
    expect(model).toBeDefined();
    expect(model).toEqual(mockModel);
  });

  it("uses default model ID claude-sonnet-4-6 when not specified", () => {
    const mockProvider = vi.fn().mockReturnValue({ _type: "model" });
    createAnthropicMock.mockReturnValue(mockProvider as unknown as ReturnType<typeof createAnthropic>);

    getAnthropicModel();
    expect(mockProvider).toHaveBeenCalledWith("claude-sonnet-4-6");
  });

  it("accepts a custom model ID", () => {
    const mockProvider = vi.fn().mockReturnValue({ _type: "model" });
    createAnthropicMock.mockReturnValue(mockProvider as unknown as ReturnType<typeof createAnthropic>);

    getAnthropicModel("claude-opus-4-6");
    expect(mockProvider).toHaveBeenCalledWith("claude-opus-4-6");
  });

  it("uses ANTHROPIC_API_KEY env var when set", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";
    const mockProvider = vi.fn().mockReturnValue({});
    createAnthropicMock.mockReturnValue(mockProvider as unknown as ReturnType<typeof createAnthropic>);

    getAnthropicModel();
    expect(createAnthropicMock).toHaveBeenCalledWith({ apiKey: "sk-ant-test-key" });
  });

  it("falls back to CLI credentials when ANTHROPIC_API_KEY is not set", () => {
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockReturnValue(
      JSON.stringify({ api_key: "sk-ant-cli-key" }) as unknown as ReturnType<typeof readFileSync>
    );
    const mockProvider = vi.fn().mockReturnValue({});
    createAnthropicMock.mockReturnValue(mockProvider as unknown as ReturnType<typeof createAnthropic>);

    getAnthropicModel();
    expect(createAnthropicMock).toHaveBeenCalledWith({ apiKey: "sk-ant-cli-key" });
  });

  it("creates provider without apiKey when no credentials are available", () => {
    delete process.env.ANTHROPIC_API_KEY;
    readFileSyncMock.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const mockProvider = vi.fn().mockReturnValue({});
    createAnthropicMock.mockReturnValue(mockProvider as unknown as ReturnType<typeof createAnthropic>);

    getAnthropicModel();
    expect(createAnthropicMock).toHaveBeenCalledWith({});
  });
});

// ─── toAISDKTools() ───────────────────────────────────────────────────────────

describe("toAISDKTools()", () => {
  const toolMock = vi.mocked(tool);

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: tool() returns an object with _type marker
    toolMock.mockImplementation((def: Record<string, unknown>) => ({
      ...def,
      _type: "ai-sdk-tool",
    }) as unknown as ReturnType<typeof tool>);
  });

  it("returns an object with one entry per tool", () => {
    const tools = [makeSharedTool("roll_dice"), makeSharedTool("roll_test")];
    const ctx = makeToolContext();

    const result = toAISDKTools(tools, ctx);

    expect(Object.keys(result)).toHaveLength(2);
    expect(result).toHaveProperty("roll_dice");
    expect(result).toHaveProperty("roll_test");
  });

  it("calls tool() for each shared tool", () => {
    const tools = [makeSharedTool("roll_dice"), makeSharedTool("create_character")];
    const ctx = makeToolContext();

    toAISDKTools(tools, ctx);

    expect(toolMock).toHaveBeenCalledTimes(2);
  });

  it("passes description from SharedToolDefinition to tool()", () => {
    const sharedTool = makeSharedTool("roll_dice");
    const ctx = makeToolContext();

    toAISDKTools([sharedTool], ctx);

    const callArg = toolMock.mock.calls[0][0] as Record<string, unknown>;
    expect(callArg.description).toBe("Tool: roll_dice");
  });

  it("passes inputSchema from SharedToolDefinition as inputSchema to tool()", () => {
    const schema = z.object({ expression: z.string() });
    const sharedTool = makeSharedTool("roll_dice", schema);
    const ctx = makeToolContext();

    toAISDKTools([sharedTool], ctx);

    const callArg = toolMock.mock.calls[0][0] as Record<string, unknown>;
    expect(callArg.inputSchema).toBe(schema);
  });

  it("wraps handler in an execute function that injects ToolContext", async () => {
    const handlerMock = vi.fn().mockResolvedValue({ total: 7 });
    const sharedTool: SharedToolDefinition = {
      name: "roll_dice",
      description: "Roll dice",
      inputSchema: z.object({ expression: z.string() }),
      handler: handlerMock,
    };
    const ctx = makeToolContext();

    // Capture the execute function passed to tool()
    let capturedExecute: ((args: unknown) => Promise<unknown>) | undefined;
    toolMock.mockImplementation((def: Record<string, unknown>) => {
      capturedExecute = def.execute as (args: unknown) => Promise<unknown>;
      return { ...def, _type: "ai-sdk-tool" } as unknown as ReturnType<typeof tool>;
    });

    toAISDKTools([sharedTool], ctx);

    expect(capturedExecute).toBeDefined();
    const input = { expression: "2d6" };
    const result = await capturedExecute!(input);

    expect(handlerMock).toHaveBeenCalledWith(input, ctx);
    expect(result).toEqual({ total: 7 });
  });

  it("returns an empty object when given an empty tools array", () => {
    const ctx = makeToolContext();
    const result = toAISDKTools([], ctx);
    expect(result).toEqual({});
  });

  it("can handle all 116 shared tools without error", async () => {
    const { allSharedTools } = await import("@rpg-mcp/tools");
    const ctx = makeToolContext();

    const result = toAISDKTools(allSharedTools, ctx);

    expect(Object.keys(result)).toHaveLength(allSharedTools.length);
    expect(Object.keys(result)).toHaveLength(toolMock.mock.calls.length);
  });
});

// ─── activeTools() ────────────────────────────────────────────────────────────

describe("activeTools()", () => {
  const allToolNames = [
    "roll_dice",
    "roll_test",
    "push_roll",
    "resist_consequence",
    "flashback",
    "recover_stress",
    "create_character",
    "get_character",
    "update_character",
    "list_characters",
    "delete_character",
    "create_session",
    "get_session",
    "load_session",
    "list_sessions",
    "delete_session",
    "add_note",
    "search_notes",
    "start_combat",
    "roll_initiative",
    "attack",
    "apply_damage",
    "add_combat_condition",
    "next_turn",
    "end_combat",
    "get_combat_state",
    "get_time",
    "set_time",
    "advance_time",
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    "get_available_leads",
    "reveal_lead",
    "search_leads",
    "get_discovered_leads",
    "suggest_lead_opportunity",
    "get_gm_guidance",
    "quick_research",
    "batch_lookup",
    "generate_world_seed",
    "generate_monsters",
    "generate_encounters",
    "generate_locations",
    "generate_npcs",
    "save_generation_result",
    "assemble_world_pack",
    "list_world_packs",
    "load_world_pack",
    "load_world_summary",
    "start_investigation",
    "add_evidence",
    "test_hypothesis",
    "get_investigation_status",
    "create_portable_clue",
    "reveal_clue",
  ];

  const makeTools = (names: string[]) => names.map((n) => makeSharedTool(n));

  it("returns an array of strings", () => {
    const tools = makeTools(["roll_dice", "roll_test"]);
    const result = activeTools(tools, "exploration");
    expect(Array.isArray(result)).toBe(true);
  });

  it("returns only tools that exist in the provided tools array", () => {
    // Only give it roll_dice, not roll_test
    const tools = makeTools(["roll_dice"]);
    const result = activeTools(tools, "exploration");
    expect(result).toContain("roll_dice");
    expect(result).not.toContain("roll_test");
  });

  it("exploration phase includes core dice and exploration tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "exploration");
    expect(result).toContain("roll_dice");
    expect(result).toContain("roll_test");
    expect(result).toContain("get_character");
    expect(result).toContain("get_gm_guidance");
  });

  it("exploration phase does not include combat-only tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "exploration");
    expect(result).not.toContain("start_combat");
    expect(result).not.toContain("roll_initiative");
    expect(result).not.toContain("end_combat");
  });

  it("combat phase includes combat tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "combat");
    expect(result).toContain("start_combat");
    expect(result).toContain("attack");
    expect(result).toContain("roll_initiative");
    expect(result).toContain("end_combat");
    expect(result).toContain("get_combat_state");
  });

  it("combat phase does not include world-gen tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "combat");
    expect(result).not.toContain("generate_world_seed");
    expect(result).not.toContain("generate_monsters");
  });

  it("world-gen phase includes generation tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "world-gen");
    expect(result).toContain("generate_world_seed");
    expect(result).toContain("save_generation_result");
    expect(result).toContain("assemble_world_pack");
  });

  it("world-gen phase does not include combat tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "world-gen");
    expect(result).not.toContain("attack");
    expect(result).not.toContain("start_combat");
  });

  it("investigation phase includes investigation tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "investigation");
    expect(result).toContain("start_investigation");
    expect(result).toContain("add_evidence");
    expect(result).toContain("test_hypothesis");
    expect(result).toContain("reveal_clue");
  });

  it("session-management phase includes session CRUD tools", () => {
    const tools = makeTools(allToolNames);
    const result = activeTools(tools, "session-management");
    expect(result).toContain("create_session");
    expect(result).toContain("get_session");
    expect(result).toContain("load_session");
    expect(result).toContain("create_character");
    expect(result).toContain("list_world_packs");
  });

  it("returns empty array when no tools match the phase's tool set", () => {
    const tools = makeTools(["some_unknown_tool"]);
    const result = activeTools(tools, "combat");
    expect(result).toHaveLength(0);
  });

  it("all phase results are subsets of the provided tools", () => {
    const phases: GamePhase[] = [
      "exploration",
      "combat",
      "world-gen",
      "investigation",
      "session-management",
    ];
    const tools = makeTools(allToolNames);
    const registeredNames = new Set(allToolNames);

    for (const phase of phases) {
      const result = activeTools(tools, phase);
      for (const name of result) {
        expect(registeredNames.has(name), `${name} not in registered tools for phase ${phase}`).toBe(true);
      }
    }
  });

  it("each phase returns a non-empty subset when given a full tool set", async () => {
    const { allSharedTools } = await import("@rpg-mcp/tools");
    const phases: GamePhase[] = [
      "exploration",
      "combat",
      "world-gen",
      "investigation",
      "session-management",
    ];

    for (const phase of phases) {
      const result = activeTools(allSharedTools, phase);
      expect(result.length, `phase '${phase}' returned empty active tools`).toBeGreaterThan(0);
    }
  });
});
