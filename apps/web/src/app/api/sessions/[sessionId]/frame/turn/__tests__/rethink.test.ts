/**
 * POST /frame/turn/decision with "rethink" (#577 S4, C7): a turn paused at
 * STAKES ("Roll or Rethink?") is dropped. No tool runs — the held roll never
 * rolls and nothing is spent — pendingTurn is cleared, frameTurn,
 * frameHistory and turnBeats stay as they were, and the response is the
 * pre-turn frame. The player's next turn plays under the same turn number.
 *
 * Real SQLite, real shared tools, real request ledger, real turn and
 * decision routes — only the model is scripted.
 */
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  PendingTurnSchema,
  type GameFrame,
  type PendingTurnStakes,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import { rollTestTool } from "@mythxengine/tools";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-rethink-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    model: undefined as unknown,
    publish: vi.fn(),
  };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@/lib/ai-provider", async () => {
  // BOOKKEEP (after NARRATE) goes to a silent model, off the scripted one.
  const { withBookkeepModel } = await import("@/server/frames/__tests__/helpers/bookkeep-model");
  return { getModel: () => withBookkeepModel(fixture.model as MockLanguageModelV3) };
});
vi.mock("@mythxengine/agents/system-prompt", () => ({
  buildSystemPromptParts: async () => ({ staticPart: "Fixture GM", dynamicPart: "" }),
}));
vi.mock("@mythxengine/agents", () => ({
  startChatTurnSpan: () => ({
    span: { setAttributes: vi.fn() },
    runInContext: <T>(fn: () => T): T => fn(),
  }),
  endChatTurnSpan: vi.fn(),
  startChildSpan: () => ({ setAttribute: vi.fn() }),
  endChildSpan: vi.fn(),
  setActiveSpanAttributes: vi.fn(),
  setSpanIO: vi.fn(),
  setTraceIO: vi.fn(),
}));
vi.mock("@/server/gm-turn/prompt-inputs", () => ({
  buildGMTurnPromptInputs: async () => ({}),
  formatTurnFacts: () => "",
}));
vi.mock("@/server/frames/scene-art", () => ({
  pictureArtAvailable: vi.fn(),
  requestPicture: vi.fn(),
}));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: vi.fn() }));
vi.mock("@/server/eventBus", async (original) => ({
  ...(await original<typeof import("@/server/eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { scheduleFrameMemory } = await import("@/server/frames/schedule-memory");
const { POST: postTurn } = await import("../route");
const { POST: postDecision } = await import("../decision/route");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;
type ScriptStep = { text?: string; call?: { name: string; input: Record<string, unknown> } };

function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let step = 0;
  const model = new MockLanguageModelV3({
    doStream: async () => {
      const next = script[step++];
      if (!next) throw new Error("Unexpected extra model step");
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (next.text) {
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: next.text },
          { type: "text-end", id: "text" }
        );
      }
      if (next.call) {
        parts.push({
          type: "tool-call",
          toolCallId: `tool-${step}`,
          toolName: next.call.name,
          input: JSON.stringify(next.call.input),
        });
      }
      parts.push({
        type: "finish",
        finishReason: {
          unified: next.call ? "tool-calls" : "stop",
          raw: next.call ? "tool_calls" : "stop",
        },
        usage: {
          inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
      });
      return {
        stream: new ReadableStream<StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  });
  fixture.model = model;
  return model;
}

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  sessionId = `rethink-${++counter}`;
  const session = createEmptySession(sessionId, "Rethink fixture");
  session.rng = { seed: 1, cursor: 0 };
  session.characters.hero = {
    id: "hero",
    name: "Marlowe",
    archetypeId: "scout",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 7, max: 7 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: CharacterInventorySchema.parse({ mode: "itemized", gold: 10 }),
    conditions: [],
    flags: [],
    personality: [],
    background: "Fixture scout",
    psychology: createEmptyPsychology(),
  };
  await getSessionManager().create(session);
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function stored(): SessionState {
  return JSON.parse(getSessionState(getDb(fixture.dbPath), sessionId)!) as SessionState;
}

/** Ledger tool rows recorded under a request. */
function toolRows(requestId: string): number {
  const { n } = getDb(fixture.dbPath)
    .prepare("SELECT COUNT(*) AS n FROM frame_turn_tool_calls WHERE request_id = ?")
    .get(requestId) as { n: number };
  return n;
}

/** A desperate roll the player typed with no stakes: the STAKES gate holds it. */
const desperateRoll = (): ScriptStep => ({
  call: {
    name: "roll_test",
    input: {
      sessionId,
      characterId: "hero",
      ability: "WIT",
      difficulty: "easy",
      position: "desperate",
    },
  },
});
/** A plain roll: pauses at DECIDE on a push offer. */
const extremeRoll = (): ScriptStep => ({
  call: {
    name: "roll_test",
    input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
  },
});

async function cookie(): Promise<string> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

async function turn(text: string, expectedTurn: number, requestId = randomUUID()) {
  return postTurn(
    new Request(`http://localhost/api/sessions/${sessionId}/frame/turn`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await cookie() },
      body: JSON.stringify({ requestId, text, expectedTurn }),
    }),
    { params: Promise.resolve({ sessionId }) }
  );
}

async function decide(body: unknown): Promise<Response> {
  return postDecision(
    new Request(`http://localhost/api/sessions/${sessionId}/frame/turn/decision`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await cookie() },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ sessionId }) }
  );
}

/** Play an unstaked desperate turn through POST /frame/turn; it pauses at STAKES. */
async function pauseAtStakes(expectedTurn: number): Promise<PendingTurnStakes> {
  scriptedModel([desperateRoll()]);
  const response = await turn("Leap the chasm", expectedTurn);
  expect(response.status).toBe(200);
  const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
  if (pending.phase !== "stakes") throw new Error("expected a STAKES pause");
  return pending;
}

describe("POST /frame/turn/decision — rethink on a STAKES pause (#577 S4)", () => {
  it("runs no tool, clears pendingTurn and leaves frameTurn, frameHistory and turnBeats alone", async () => {
    // One committed turn first, so the pre-turn frame is a real one.
    scriptedModel([{}, { text: "Marlowe studies the gap." }]);
    const first = await turn("Look around", 0);
    expect(first.status).toBe(200);
    const { frame: committed } = (await first.json()) as { frame: GameFrame };

    const pending = await pauseAtStakes(1);
    expect(pending.turn).toBe(2);
    const before = stored();
    const rolled = vi.spyOn(rollTestTool, "handler");
    onTestFinished(() => rolled.mockRestore());
    const model = scriptedModel([]);
    vi.mocked(scheduleFrameMemory).mockClear();

    const requestId = randomUUID();
    const response = await decide({
      requestId,
      decisionId: pending.awaiting.decisionId,
      choice: "rethink",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = (await response.json()) as {
      rethink: true;
      frame: GameFrame;
      requestId: string;
      beats?: unknown;
    };
    expect(body.rethink).toBe(true);
    expect(body.requestId).toBe(requestId);
    expect(body).not.toHaveProperty("beats");
    // The pre-turn frame: the last committed turn, not the stakes beat.
    expect(body.frame.turn).toBe(1);
    expect(body.frame.narration).toBe(committed.narration);
    expect(body.frame.awaiting).toBeUndefined();

    expect(rolled).not.toHaveBeenCalled();
    expect(model.doStreamCalls).toHaveLength(0);
    expect(toolRows(requestId)).toBe(0);
    expect(scheduleFrameMemory).not.toHaveBeenCalled();

    const after = stored();
    expect(after.worldState).not.toHaveProperty("pendingTurn");
    expect(after.worldState.frameTurn).toBe(before.worldState.frameTurn);
    expect(after.worldState.frameTurn).toBe(1);
    expect(after.worldState.frameHistory).toEqual(before.worldState.frameHistory);
    expect(after.worldState.turnBeats).toEqual(before.worldState.turnBeats);
    expect(after.rng).toEqual(before.rng);
    expect(after.characters.hero).toEqual(before.characters.hero);
  });

  it("replays the same rethink request with the same result", async () => {
    const pending = await pauseAtStakes(0);
    const requestId = randomUUID();
    const body = { requestId, decisionId: pending.awaiting.decisionId, choice: "rethink" };
    const first = await decide(body);
    expect(first.status).toBe(200);
    const original = (await first.json()) as { rethink: true; frame: GameFrame };
    const afterFirst = stored();

    const again = await decide(body);
    expect(again.status).toBe(200);
    expect(again.headers.get("x-frame-request-replayed")).toBe("true");
    expect(again.headers.get("Cache-Control")).toContain("no-store");
    expect(await again.json()).toEqual({
      rethink: true,
      frame: original.frame,
      requestId,
      replayed: true,
    });
    expect(stored()).toEqual(afterFirst);
  });

  it("a new turn with the pre-pause expectedTurn plays after a rethink", async () => {
    const pending = await pauseAtStakes(0);
    expect(stored().worldState).not.toHaveProperty("frameTurn");
    const rethink = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "rethink",
    });
    expect(rethink.status).toBe(200);

    scriptedModel([{}, { text: "Marlowe looks for a rope instead." }]);
    const response = await turn("Look for a rope", 0);
    expect(response.status).toBe(200);
    const { frame } = (await response.json()) as { frame: GameFrame };
    expect(frame).toMatchObject({
      turn: pending.turn,
      narration: "Marlowe looks for a rope instead.",
    });
    const session = stored();
    expect(session.worldState.frameTurn).toBe(pending.turn);
    expect(session.worldState).not.toHaveProperty("pendingTurn");
  });

  it("the rethought decision is spent: roll after it is a 409 FRAME_DECISION_STALE", async () => {
    const pending = await pauseAtStakes(0);
    await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "rethink",
    });
    const before = stored();
    const rolled = vi.spyOn(rollTestTool, "handler");
    onTestFinished(() => rolled.mockRestore());
    const response = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "roll",
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_STALE" });
    expect(rolled).not.toHaveBeenCalled();
    expect(stored()).toEqual(before);
  });

  it("rethink on a push decision is a 409 FRAME_DECISION_MISMATCH that changes nothing", async () => {
    scriptedModel([extremeRoll(), {}]);
    const paused = await turn("Pick the lock", 0);
    expect(paused.status).toBe(200);
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(pending.awaiting.kind).toBe("push");
    const before = stored();
    const model = scriptedModel([]);

    const response = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "rethink",
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_MISMATCH" });
    expect(model.doStreamCalls).toHaveLength(0);
    expect(stored()).toEqual(before);
  });
});
