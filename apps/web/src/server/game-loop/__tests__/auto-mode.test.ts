/**
 * Auto-mode manager unit tests
 *
 * Verifies state transitions and control API without calling AI or EventBus.
 * Uses vi.mock to stub out all external dependencies.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// Module mocks — must be set up before importing the module under test
// ---------------------------------------------------------------------------

vi.mock("zod", async () => {
  const actual = await vi.importActual("zod");
  return actual;
});

vi.mock("ai", () => ({
  generateObject: vi.fn().mockResolvedValue({
    object: {
      tool: "advance_time",
      input: { sessionId: "test-session" },
      reasoning: "Advancing time to progress the story",
    },
  }),
}));

vi.mock("@/lib/ai-provider", () => ({
  getAnthropicModel: vi.fn(() => "mock-model"),
}));

// Don't mock @mythxengine/types: importing @mythxengine/agents (for
// withSessionSpan) transitively pulls in @mythxengine/engine, which
// needs the real isSuccessful / isPartialOrWorse / etc. helpers.

vi.mock("@/server/eventBus", () => ({
  getEventBus: vi.fn(() => ({
    publish: vi.fn(),
  })),
  Channels: {
    action: (sessionId: string) => `session:${sessionId}:action`,
  },
  createEvent: vi.fn((type, channel, payload, source, sessionId) => ({
    id: "test-id",
    type,
    channel,
    payload,
    source,
    sessionId,
    timestamp: Date.now(),
  })),
}));

vi.mock("@/server/game-loop/context", () => ({
  getGameLoopContext: vi.fn(() => ({
    sessions: {
      get: vi.fn().mockResolvedValue({
        playMode: "auto",
        characters: {},
        npcs: {},
        enemies: {},
        combat: null,
        flags: [],
        worldState: {},
        gameTime: { day: 1, hour: 6, minute: 0 },
        activeClocks: [],
        metadata: { id: "test-session", name: "Test" },
      }),
    },
  })),
}));

vi.mock("@/server/game-loop/registry", () => ({
  getToolRegistry: vi.fn(
    () =>
      new Map([
        [
          "advance_time",
          { description: "Advance game time", inputSchema: { parse: vi.fn((x) => x) } },
        ],
        ["frame_scene", { description: "Frame a scene", inputSchema: { parse: vi.fn((x) => x) } }],
      ])
  ),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import {
  startAutoMode,
  stopAutoMode,
  pauseAutoMode,
  resumeAutoMode,
  getAutoModeStatus,
  applyAutoModeCommand,
  stopAllAutoMode,
} from "../auto-mode";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AutoMode state management", () => {
  const SESSION = "test-session-123";

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    stopAutoMode(SESSION);
    stopAllAutoMode();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("starts in idle state", () => {
    expect(getAutoModeStatus(SESSION)).toBe("idle");
  });

  it("transitions idle → running on start", () => {
    startAutoMode(SESSION, 5000);
    expect(getAutoModeStatus(SESSION)).toBe("running");
  });

  it("transitions running → paused on pause", () => {
    startAutoMode(SESSION, 5000);
    pauseAutoMode(SESSION);
    expect(getAutoModeStatus(SESSION)).toBe("paused");
  });

  it("transitions paused → running on resume", () => {
    startAutoMode(SESSION, 5000);
    pauseAutoMode(SESSION);
    resumeAutoMode(SESSION);
    expect(getAutoModeStatus(SESSION)).toBe("running");
  });

  it("transitions running → idle on stop", () => {
    startAutoMode(SESSION, 5000);
    stopAutoMode(SESSION);
    expect(getAutoModeStatus(SESSION)).toBe("idle");
  });

  it("stopAutoMode is safe when session not started", () => {
    expect(() => stopAutoMode("no-such-session")).not.toThrow();
  });

  it("pauseAutoMode is no-op when not running", () => {
    pauseAutoMode(SESSION); // not running yet
    expect(getAutoModeStatus(SESSION)).toBe("idle");
  });

  it("resumeAutoMode is no-op when not paused", () => {
    resumeAutoMode(SESSION); // not paused
    expect(getAutoModeStatus(SESSION)).toBe("idle");
  });

  it("applyAutoModeCommand start transitions to running", () => {
    applyAutoModeCommand(SESSION, { command: "start", tickIntervalMs: 5000 });
    expect(getAutoModeStatus(SESSION)).toBe("running");
  });

  it("applyAutoModeCommand stop transitions to idle", () => {
    startAutoMode(SESSION, 5000);
    applyAutoModeCommand(SESSION, { command: "stop" });
    expect(getAutoModeStatus(SESSION)).toBe("idle");
  });

  it("applyAutoModeCommand pause transitions to paused", () => {
    startAutoMode(SESSION, 5000);
    applyAutoModeCommand(SESSION, { command: "pause" });
    expect(getAutoModeStatus(SESSION)).toBe("paused");
  });

  it("applyAutoModeCommand resume transitions to running", () => {
    startAutoMode(SESSION, 5000);
    pauseAutoMode(SESSION);
    applyAutoModeCommand(SESSION, { command: "resume" });
    expect(getAutoModeStatus(SESSION)).toBe("running");
  });

  it("stopAllAutoMode stops multiple sessions", () => {
    const SESSION_2 = "test-session-456";
    startAutoMode(SESSION, 5000);
    startAutoMode(SESSION_2, 5000);

    stopAllAutoMode();

    expect(getAutoModeStatus(SESSION)).toBe("idle");
    expect(getAutoModeStatus(SESSION_2)).toBe("idle");
  });
});
