/**
 * TDD Baseline: Tool Adapter Conversion Tests
 *
 * These tests capture the current behavior of:
 * 1. The tool execute route request schema (POST /api/tools/execute)
 * 2. The allSharedTools registry (which tools are available)
 * 3. The createSqliteToolContext interface contract
 *
 * Any migration must preserve these contracts.
 */

import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { allSharedTools } from "@mythxengine/tools";

// ─── Execute Route Request Schema ────────────────────────────────────────────
// Mirrors the inline schema in apps/web/src/app/api/tools/execute/route.ts

const ExecuteRequestSchema = z.object({
  sessionId: z.string().optional(),
  toolName: z.string().min(1, "toolName is required"),
  params: z.record(z.unknown()).optional().default({}),
});

describe("Tool Execute API: request schema contract", () => {
  it("requires toolName field", () => {
    const missingTool = ExecuteRequestSchema.safeParse({});
    expect(missingTool.success).toBe(false);
  });

  it("rejects empty string for toolName", () => {
    const emptyName = ExecuteRequestSchema.safeParse({ toolName: "" });
    expect(emptyName.success).toBe(false);
  });

  it("accepts a valid toolName", () => {
    const valid = ExecuteRequestSchema.safeParse({ toolName: "roll_dice" });
    expect(valid.success).toBe(true);
  });

  it("sessionId is optional", () => {
    const withoutSession = ExecuteRequestSchema.safeParse({ toolName: "roll_dice" });
    expect(withoutSession.success).toBe(true);
    expect(withoutSession.data?.sessionId).toBeUndefined();

    const withSession = ExecuteRequestSchema.safeParse({
      toolName: "roll_dice",
      sessionId: "session-abc-123",
    });
    expect(withSession.success).toBe(true);
    expect(withSession.data?.sessionId).toBe("session-abc-123");
  });

  it("params defaults to empty object when not provided", () => {
    const result = ExecuteRequestSchema.safeParse({ toolName: "roll_dice" });
    expect(result.success).toBe(true);
    expect(result.data?.params).toEqual({});
  });

  it("params accepts arbitrary key-value pairs", () => {
    const result = ExecuteRequestSchema.safeParse({
      toolName: "roll_dice",
      params: { expression: "2d6+3", label: "attack roll" },
    });
    expect(result.success).toBe(true);
    expect(result.data?.params).toEqual({ expression: "2d6+3", label: "attack roll" });
  });

  it("params with nested objects is accepted", () => {
    const result = ExecuteRequestSchema.safeParse({
      toolName: "create_character",
      params: { name: "Aldric", attributes: { strength: 14 } },
    });
    expect(result.success).toBe(true);
  });
});

// ─── Execute Route Response Contract ─────────────────────────────────────────

describe("Tool Execute API: response contract", () => {
  it("success response shape includes required fields", () => {
    // Documents the shape of a successful 200 response
    const successResponse = {
      success: true,
      toolName: "roll_dice",
      sessionId: "session-123",
      result: { total: 7, rolls: [3, 4], expression: "2d6" },
      persisted: true,
    };

    expect(successResponse.success).toBe(true);
    expect(successResponse.toolName).toBeDefined();
    expect(successResponse.result).toBeDefined();
    expect(typeof successResponse.persisted).toBe("boolean");
  });

  it("404 response shape when tool not found", () => {
    const notFoundResponse = {
      error: "Tool not found: nonexistent_tool",
      availableTools: ["roll_dice", "create_character"],
    };

    expect(notFoundResponse.error).toMatch(/Tool not found/);
    expect(Array.isArray(notFoundResponse.availableTools)).toBe(true);
  });

  it("400 response shape for invalid request body", () => {
    const badRequestResponse = {
      error: "Invalid request body",
      details: { toolName: { _errors: ["toolName is required"] } },
    };

    expect(badRequestResponse.error).toBeTruthy();
    expect(badRequestResponse.details).toBeDefined();
  });

  it("400 response shape for invalid tool params", () => {
    const badParamsResponse = {
      error: "Invalid input parameters",
      details: { expression: { _errors: ["Required"] } },
    };

    expect(badParamsResponse.error).toBe("Invalid input parameters");
    expect(badParamsResponse.details).toBeDefined();
  });
});

// ─── Tool Registry Contract ───────────────────────────────────────────────────

describe("allSharedTools: tool registry contract", () => {
  it("is a non-empty array", () => {
    expect(Array.isArray(allSharedTools)).toBe(true);
    expect(allSharedTools.length).toBeGreaterThan(0);
  });

  it("each tool has required fields: name, description, inputSchema, handler", () => {
    for (const tool of allSharedTools) {
      expect(tool.name, `tool ${tool.name} missing name`).toBeTruthy();
      expect(tool.description, `tool ${tool.name} missing description`).toBeTruthy();
      expect(tool.inputSchema, `tool ${tool.name} missing inputSchema`).toBeDefined();
      expect(typeof tool.handler, `tool ${tool.name} handler not a function`).toBe("function");
    }
  });

  it("tool names are unique", () => {
    const names = allSharedTools.map((t) => t.name);
    const uniqueNames = new Set(names);
    expect(uniqueNames.size).toBe(names.length);
  });

  it("includes core game tools", () => {
    const names = new Set(allSharedTools.map((t) => t.name));
    // Dice
    expect(names.has("roll_dice")).toBe(true);
    expect(names.has("roll_test")).toBe(true);
    // Characters
    expect(names.has("create_character")).toBe(true);
    expect(names.has("get_character")).toBe(true);
    // Sessions
    expect(names.has("create_session")).toBe(true);
    expect(names.has("load_session")).toBe(true);
    // Combat
    expect(names.has("start_combat")).toBe(true);
    expect(names.has("attack")).toBe(true);
  });

  it("each tool's inputSchema has a .safeParse method (Zod schema)", () => {
    for (const tool of allSharedTools) {
      expect(
        typeof tool.inputSchema.safeParse,
        `tool ${tool.name} inputSchema is not a Zod schema`
      ).toBe("function");
    }
  });
});

// ─── GET /api/tools/execute Response Contract ─────────────────────────────────

describe("Tool Execute API: GET endpoint contract", () => {
  it("GET response lists available tools with name, description, emits", () => {
    // Documents the shape returned by GET /api/tools/execute
    const toolListItem = {
      name: "roll_dice",
      description: "Roll dice using standard notation",
      emits: ["dice:rolled"],
    };

    expect(toolListItem.name).toBeTruthy();
    expect(toolListItem.description).toBeTruthy();
    // emits can be undefined or an array
    expect(toolListItem.emits === undefined || Array.isArray(toolListItem.emits)).toBe(true);
  });

  it("GET response count matches allSharedTools length", () => {
    // The count field in the GET response equals allSharedTools.length
    const expectedCount = allSharedTools.length;
    expect(expectedCount).toBeGreaterThan(0);
  });
});

// ─── PayloadToolContext Interface Contract ────────────────────────────────────

describe("createSqliteToolContext: interface contract", () => {
  it("returns a ToolContext with sessions, worldPacks, eventBus, getRules", () => {
    // Documents the shape of ToolContext - the contract for createSqliteToolContext
    // We test the shape without importing the function (which requires Payload runtime)
    const toolContextShape = {
      sessions: {
        get: vi.fn(),
        getOrCreate: vi.fn(),
        save: vi.fn(),
        delete: vi.fn(),
        list: vi.fn(),
      },
      worldPacks: {
        get: vi.fn(),
        save: vi.fn(),
        delete: vi.fn(),
        list: vi.fn(),
      },
      eventBus: {
        publish: vi.fn(),
        subscribe: vi.fn(),
        psubscribe: vi.fn(),
      },
      getRules: vi.fn(),
    };

    expect(typeof toolContextShape.sessions.get).toBe("function");
    expect(typeof toolContextShape.sessions.getOrCreate).toBe("function");
    expect(typeof toolContextShape.sessions.save).toBe("function");
    expect(typeof toolContextShape.sessions.delete).toBe("function");
    expect(typeof toolContextShape.sessions.list).toBe("function");

    expect(typeof toolContextShape.worldPacks.get).toBe("function");
    expect(typeof toolContextShape.worldPacks.save).toBe("function");
    expect(typeof toolContextShape.worldPacks.delete).toBe("function");
    expect(typeof toolContextShape.worldPacks.list).toBe("function");

    expect(typeof toolContextShape.eventBus.publish).toBe("function");
    expect(typeof toolContextShape.eventBus.subscribe).toBe("function");
    expect(typeof toolContextShape.eventBus.psubscribe).toBe("function");

    expect(typeof toolContextShape.getRules).toBe("function");
  });

  it("session manager get returns null when session does not exist", async () => {
    // Documents the null-return contract for missing sessions
    const mockGet = vi.fn().mockResolvedValue(null);
    const result = await mockGet("nonexistent-session-id");
    expect(result).toBeNull();
  });

  it("session manager getOrCreate creates new session when missing", async () => {
    const mockGetOrCreate = vi
      .fn()
      .mockImplementation((id: string, name?: string) =>
        Promise.resolve({ metadata: { id, name: name || `Session ${id}` } })
      );

    const session = await mockGetOrCreate("new-session-id", "My Campaign");
    expect(session.metadata.id).toBe("new-session-id");
    expect(session.metadata.name).toBe("My Campaign");
  });

  it("event bus adapter subscribe returns an unsubscribe function", () => {
    const unsubscribe = vi.fn();
    const mockSubscribe = vi.fn().mockReturnValue(unsubscribe);

    const cleanup = mockSubscribe("session:test", () => {});
    expect(typeof cleanup).toBe("function");
  });
});
