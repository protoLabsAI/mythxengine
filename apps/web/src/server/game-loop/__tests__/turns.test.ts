/**
 * #1231: checkTurnAllowed and buildTurnSnapshot read the session through
 * storage. The storage module is mocked so these tests never open a real
 * database; each test seeds the meta/state the module reads back.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const storage = vi.hoisted(() => ({
  getDb: vi.fn(() => ({ fake: "db" })),
  getSessionMeta: vi.fn<(db: unknown, sessionId: string) => unknown>(),
  getSessionState: vi.fn<(db: unknown, sessionId: string) => string | null>(),
}));

vi.mock("@mythxengine/storage", () => storage);

vi.mock("../../../lib/data-paths", () => ({ DB_PATH: "/fake/mythx.db" }));

vi.mock("../../eventBus", () => ({
  getEventBus: vi.fn(),
  Channels: { state: (id: string) => `state:${id}` },
  createEvent: vi.fn(),
}));

import { buildTurnSnapshot, checkTurnAllowed } from "../turns";

const SESSION = "session-1";

function seed(state: unknown, meta: unknown = { id: SESSION }): void {
  storage.getSessionMeta.mockReturnValue(meta);
  storage.getSessionState.mockReturnValue(state === null ? null : JSON.stringify(state));
}

const players = {
  alice: { id: "alice", name: "Alice", controlType: "human", characterId: "char-a" },
  bob: {
    id: "bob",
    name: "Bob",
    controlType: "human",
    characterId: "char-b",
    status: "waiting_for_input",
    pendingAction: {
      prompt: "What does Bob do?",
      choices: ["Fight", "Flee"],
      requestedAt: "2026-11-28T00:00:00Z",
    },
  },
  robo: { id: "robo", name: "Robo", controlType: "ai" },
};

function activeTurns(currentPlayerId: string | null) {
  return {
    strategy: "round_robin",
    turnOrder: ["alice", "bob", "robo"],
    currentPlayerIndex: 1,
    currentPlayerId,
    round: 3,
    waitingForHumanInput: true,
  };
}

beforeEach(() => {
  storage.getDb.mockClear();
  storage.getSessionMeta.mockReset();
  storage.getSessionState.mockReset();
});

describe("checkTurnAllowed", () => {
  it("allows the action when the session state is missing", () => {
    seed(null);
    expect(checkTurnAllowed(SESSION, "alice")).toEqual({ allowed: true });
    expect(storage.getDb).toHaveBeenCalledWith("/fake/mythx.db");
    expect(storage.getSessionState).toHaveBeenCalledWith({ fake: "db" }, SESSION);
  });

  it("allows anyone when turns are not active", () => {
    seed({ players });
    expect(checkTurnAllowed(SESSION, "alice")).toEqual({ allowed: true });
    seed({ players, turns: null });
    expect(checkTurnAllowed(SESSION, "alice")).toEqual({ allowed: true });
  });

  it("allows anyone when no current player is set", () => {
    seed({ players, turns: activeTurns(null) });
    expect(checkTurnAllowed(SESSION, "alice")).toEqual({ allowed: true });
  });

  it("allows the current player and names them", () => {
    seed({ players, turns: activeTurns("bob") });
    expect(checkTurnAllowed(SESSION, "bob")).toEqual({
      allowed: true,
      currentPlayerName: "Bob",
    });
  });

  it("always allows an AI-controlled actor", () => {
    seed({ players, turns: activeTurns("bob") });
    expect(checkTurnAllowed(SESSION, "robo")).toEqual({
      allowed: true,
      currentPlayerName: "Bob",
    });
  });

  it("rejects another human actor with a reason naming the current player", () => {
    seed({ players, turns: activeTurns("bob") });
    const result = checkTurnAllowed(SESSION, "alice");
    expect(result.allowed).toBe(false);
    expect(result.currentPlayerName).toBe("Bob");
    expect(result.reason).toContain("Bob");
  });
});

describe("buildTurnSnapshot", () => {
  it("returns null when the session meta is missing", () => {
    seed({ players }, null);
    expect(buildTurnSnapshot(SESSION)).toBeNull();
  });

  it("returns null when the session state is missing", () => {
    seed(null);
    expect(buildTurnSnapshot(SESSION)).toBeNull();
  });

  it("returns an inactive default snapshot when turns are not active", () => {
    seed({ players });
    expect(buildTurnSnapshot(SESSION)).toEqual({
      active: false,
      strategy: "round_robin",
      round: 1,
      currentPlayerId: null,
      currentPlayerName: null,
      turnOrder: [],
      waitingForHumanInput: false,
    });
  });

  it("builds turn order entries and the current player's pending action", () => {
    seed({ players, turns: activeTurns("bob") });
    expect(buildTurnSnapshot(SESSION)).toEqual({
      active: true,
      strategy: "round_robin",
      round: 3,
      currentPlayerId: "bob",
      currentPlayerName: "Bob",
      turnOrder: [
        {
          playerId: "alice",
          playerName: "Alice",
          isAI: false,
          characterId: "char-a",
          isWaitingForInput: false,
        },
        {
          playerId: "bob",
          playerName: "Bob",
          isAI: false,
          characterId: "char-b",
          isWaitingForInput: true,
        },
        {
          playerId: "robo",
          playerName: "Robo",
          isAI: true,
          characterId: undefined,
          isWaitingForInput: false,
        },
      ],
      waitingForHumanInput: true,
      pendingPrompt: "What does Bob do?",
      pendingChoices: ["Fight", "Flee"],
    });
  });

  it("omits pending fields when the current player has no pending action", () => {
    seed({ players, turns: activeTurns("alice") });
    const snapshot = buildTurnSnapshot(SESSION);
    expect(snapshot?.currentPlayerName).toBe("Alice");
    expect(snapshot?.pendingPrompt).toBeUndefined();
    expect(snapshot?.pendingChoices).toBeUndefined();
  });
});
