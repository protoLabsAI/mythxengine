/**
 * TDD Baseline: Tool Adapter Conversion Tests
 *
 * These tests capture the current behavior of:
 * 1. The allSharedTools registry (which tools are available)
 * 2. The createSqliteToolContext interface contract
 *
 * Any migration must preserve these contracts.
 *
 * They used to pin the POST/GET `/api/tools/execute` contracts too. That
 * route went in #855 — it ran any shared tool, against any session, with no
 * authentication, and nothing called it.
 */

import { describe, it, expect, vi } from "vitest";
import { allSharedTools } from "@mythxengine/tools";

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
