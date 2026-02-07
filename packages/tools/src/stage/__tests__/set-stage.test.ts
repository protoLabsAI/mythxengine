/**
 * set_stage tool tests
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  SessionState,
} from "@rpg-mcp/types";
import { setStageTool } from "../set-stage.js";
import { EventTypes } from "../../events/channels.js";

// Create mock session
function createMockSession(id: string): SessionState {
  return {
    metadata: {
      id,
      name: `Test Session ${id}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed: 12345, cursor: 0 },
    seq: 0,
    characters: {},
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
  };
}

// Mock context factory
function createMockContext(): {
  ctx: ToolContext;
  sessions: Map<string, SessionState>;
  eventBus: IEventBus;
} {
  const sessions = new Map<string, SessionState>();

  const sessionManager: ISessionManager = {
    get: vi.fn(async (id: string) => sessions.get(id) ?? null),
    getOrCreate: vi.fn(async (id: string, name?: string) => {
      if (!sessions.has(id)) {
        const session = createMockSession(id);
        if (name) session.metadata.name = name;
        sessions.set(id, session);
      }
      return sessions.get(id)!;
    }),
    save: vi.fn(async (state: SessionState) => {
      sessions.set(state.metadata.id, state);
    }),
    delete: vi.fn(async (id: string) => {
      sessions.delete(id);
    }),
    list: vi.fn(async () => Array.from(sessions.keys())),
  };

  const worldPackManager: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };

  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };

  const ctx: ToolContext = {
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: vi.fn(async () => ({ rules: {} })),
    eventBus,
  };

  return { ctx, sessions, eventBus };
}

describe("setStageTool", () => {
  let ctx: ToolContext;
  let sessions: Map<string, SessionState>;
  let eventBus: IEventBus;

  beforeEach(() => {
    const mock = createMockContext();
    ctx = mock.ctx;
    sessions = mock.sessions;
    eventBus = mock.eventBus;
    // Pre-populate a session
    sessions.set("test-session", createMockSession("test-session"));
  });

  it("has correct name and description", () => {
    expect(setStageTool.name).toBe("set_stage");
    expect(setStageTool.description).toContain("stage");
    expect(setStageTool.emits).toContain(EventTypes.STAGE_CHANGED);
  });

  it("sets narrative stage with content", async () => {
    const result = await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "narrative",
        content: {
          title: "The Dark Forest",
          text: "Towering trees block out the sky...",
          location: "dark-forest",
        },
        pushHistory: true,
      },
      ctx
    );

    expect(result.stage).toBe("narrative");
    expect(result.content).toEqual({
      type: "narrative",
      data: {
        title: "The Dark Forest",
        text: "Towering trees block out the sky...",
        location: "dark-forest",
      },
    });
    expect(result.message).toContain("narrative");
  });

  it("sets dialogue stage with NPC content", async () => {
    const result = await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "dialogue",
        content: {
          npcId: "elder-mira",
          npcName: "Elder Mira",
          portrait: "elder-mira.png",
          text: "Welcome, traveler. I have much to tell you.",
          responses: ["Tell me more", "I must go", "What happened here?"],
        },
        pushHistory: true,
      },
      ctx
    );

    expect(result.stage).toBe("dialogue");
    expect(result.content).toEqual({
      type: "dialogue",
      data: {
        npcId: "elder-mira",
        npcName: "Elder Mira",
        portrait: "elder-mira.png",
        text: "Welcome, traveler. I have much to tell you.",
        responses: ["Tell me more", "I must go", "What happened here?"],
      },
    });
  });

  it("sets media stage with image", async () => {
    const result = await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "media",
        content: {
          url: "/images/dark-forest.png",
          mediaType: "image" as const,
          caption: "The Dark Forest looms ahead",
        },
        pushHistory: true,
      },
      ctx
    );

    expect(result.stage).toBe("media");
    expect(result.content).toEqual({
      type: "media",
      data: {
        url: "/images/dark-forest.png",
        mediaType: "image",
        caption: "The Dark Forest looms ahead",
      },
    });
  });

  it("sets combat stage", async () => {
    const result = await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "combat",
        content: { title: "Ambush!" },
        pushHistory: true,
      },
      ctx
    );

    expect(result.stage).toBe("combat");
    expect(result.content).toEqual({
      type: "combat",
      data: { title: "Ambush!" },
    });
  });

  it("sets welcome stage without content", async () => {
    const result = await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "welcome",
        pushHistory: true,
      },
      ctx
    );

    expect(result.stage).toBe("welcome");
    expect(result.content).toBeNull();
    expect(result.message).toContain("welcome");
  });

  it("emits STAGE_CHANGED event via EventBus", async () => {
    await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "narrative",
        content: {
          text: "A quiet village...",
        },
        pushHistory: true,
      },
      ctx
    );

    expect(eventBus.publish).toHaveBeenCalledTimes(1);
    const [channel, event] = (eventBus.publish as ReturnType<typeof vi.fn>).mock
      .calls[0];
    expect(channel).toBe("session:test-session:state");
    expect(event.type).toBe(EventTypes.STAGE_CHANGED);
    expect(event.payload.stage).toBe("narrative");
    expect(event.payload.pushHistory).toBe(true);
    expect(event.payload.content).toEqual({
      type: "narrative",
      data: {
        title: undefined,
        text: "A quiet village...",
        location: undefined,
      },
    });
  });

  it("emits event with pushHistory=false", async () => {
    await setStageTool.handler(
      {
        sessionId: "test-session",
        stage: "narrative",
        content: { text: "temp" },
        pushHistory: false,
      },
      ctx
    );

    const [, event] = (eventBus.publish as ReturnType<typeof vi.fn>).mock
      .calls[0];
    expect(event.payload.pushHistory).toBe(false);
  });

  it("throws on invalid session", async () => {
    await expect(
      setStageTool.handler(
        {
          sessionId: "nonexistent",
          stage: "narrative",
          pushHistory: true,
        },
        ctx
      )
    ).rejects.toThrow("Session not found: nonexistent");
  });

  it("validates stage type via schema", () => {
    const result = setStageTool.inputSchema.safeParse({
      sessionId: "test",
      stage: "invalid_stage",
    });
    expect(result.success).toBe(false);
  });

  it("accepts all valid stage types", () => {
    const stages = ["welcome", "narrative", "dialogue", "media", "combat", "roll"];
    for (const stage of stages) {
      const result = setStageTool.inputSchema.safeParse({
        sessionId: "test",
        stage,
      });
      expect(result.success).toBe(true);
    }
  });

  it("defaults pushHistory to true", () => {
    const result = setStageTool.inputSchema.parse({
      sessionId: "test",
      stage: "narrative",
    });
    expect(result.pushHistory).toBe(true);
  });
});
