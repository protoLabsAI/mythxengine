/**
 * GET /frame carries a turn paused at DECIDE (#863 Phase 1, S3c).
 *
 * A turn that pauses for a push/resist answer is saved as
 * `worldState.pendingTurn`. A reload must land back on that decision, so
 * GET /frame ships `pending: { requestId, awaiting, beats }` beside the
 * frame, plus the recorded `answer` once the decision was answered but the
 * turn has not yet committed. No pending turn: the body is unchanged. A stored pendingTurn that
 * fails its schema is logged with the session id and omitted, never a 500.
 *
 * Storage is a real SQLite file in a temp directory this test owns.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import {
  createEmptySession,
  type FrameAwaiting,
  type GameFrame,
  type PendingTurn,
  type PendingTurnAnswer,
} from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-pending-"));
  return { directory, dbPath: join(directory, "fixture.db") };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { GET: getFrame } = await import("@/app/api/sessions/[sessionId]/frame/route");

let sessionId: string;
let counter = 0;

beforeEach(async () => {
  sessionId = `pending-${++counter}`;
  await getSessionManager().create(createEmptySession(sessionId, "Pending fixture"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

const awaiting: FrameAwaiting = {
  kind: "push",
  decisionId: "decision-1",
  actorId: "pc-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
};

const TOOL_RESULT = {
  toolCallId: "call-push",
  toolName: "push_roll",
  output: { outcome: "success", total: 17 },
};

function beat(id: string, overrides: Partial<GameFrame> = {}): GameFrame {
  return {
    id,
    sessionId,
    turn: 1,
    sceneType: "exploration",
    location: "The Sunken Stair",
    image: { url: null, status: "none" },
    narration: `Beat ${id}.`,
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
    beatKind: "outcome",
    ...overrides,
  };
}

function pendingTurn(): PendingTurn {
  return {
    turn: 1,
    phase: "decide",
    requestId: "request-1",
    awaiting,
    beats: [beat("beat-1"), beat("beat-2", { awaiting })],
    toolResults: [],
  };
}

async function storePendingTurn(value: unknown): Promise<void> {
  await getSessionManager().mutate(sessionId, (state) => {
    state.worldState = { ...state.worldState, pendingTurn: value as PendingTurn };
  });
}

async function readFrame(): Promise<{ status: number; body: Record<string, unknown> }> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  const res = await getFrame(
    new Request(`http://localhost/api/sessions/${sessionId}/frame`, {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    }),
    { params: Promise.resolve({ sessionId }) }
  );
  expect(res.headers.get("cache-control")).toContain("no-store");
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("GET /frame with a turn paused at DECIDE", () => {
  it("ships the paused turn's requestId, awaiting and beats beside the frame", async () => {
    const stored = pendingTurn();
    await storePendingTurn(stored);

    const { status, body } = await readFrame();

    expect(status).toBe(200);
    expect(body.frame).toBeDefined();
    expect(body.reviewToken).toMatch(/^session-revision:\d+$/);
    expect(body.pending).toEqual({
      requestId: stored.requestId,
      awaiting: stored.awaiting,
      beats: stored.beats,
    });
    expect("answer" in (body.pending as Record<string, unknown>)).toBe(false);
  });

  it("ships the recorded answer when the decision was answered but NARRATE has not committed", async () => {
    const answer: PendingTurnAnswer = {
      choice: "push",
      toolResult: TOOL_RESULT,
    };
    const stored: PendingTurn = { ...pendingTurn(), answer };
    await storePendingTurn(stored);

    const { status, body } = await readFrame();

    expect(status).toBe(200);
    expect(body.pending).toEqual({
      requestId: stored.requestId,
      awaiting: stored.awaiting,
      beats: stored.beats,
      answer,
    });
  });

  it("ships an accept answer, which carries no tool result", async () => {
    await storePendingTurn({ ...pendingTurn(), answer: { choice: "accept" } });

    const { body } = await readFrame();

    expect((body.pending as { answer?: PendingTurnAnswer }).answer).toEqual({ choice: "accept" });
  });

  it("has no pending key when no turn is paused", async () => {
    const { status, body } = await readFrame();

    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["frame", "reviewToken"]);
    expect("pending" in body).toBe(false);
  });

  it("omits pending and warns naming the session when pendingTurn fails its schema", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // No beats: PendingTurnSchema requires at least one.
    await storePendingTurn({ ...pendingTurn(), beats: [] });

    const { status, body } = await readFrame();

    expect(status).toBe(200);
    expect(body.frame).toBeDefined();
    expect("pending" in body).toBe(false);
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.some((args) => String(args[0]).includes(sessionId))).toBe(true);
  });

});
