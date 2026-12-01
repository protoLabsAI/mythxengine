/**
 * POST /frame/turn with `opening: true` runs the server-driven opening turn
 * (KJ playtest): the body takes exactly one of `text` or `opening`, the
 * opening turn takes no `actionId`, and it is valid only on a session at
 * turn 0 with no narration — 409 FRAME_ALREADY_OPENED otherwise.
 *
 * The real route, admission and signed session cookie; the executor, the
 * session store and the ledger are stubs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptySession, type GameFrame } from "@mythxengine/types";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const mocks = vi.hoisted(() => ({
  runFrameTurn: vi.fn(),
  getSession: vi.fn(),
  register: vi.fn(),
  tryClaim: vi.fn(),
  heartbeat: vi.fn(),
  complete: vi.fn(),
  settle: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: mocks.getSession }),
  getFrameTurnRequestManager: () => ({
    register: mocks.register,
    tryClaim: mocks.tryClaim,
    heartbeat: mocks.heartbeat,
    complete: mocks.complete,
    settle: mocks.settle,
  }),
}));
vi.mock("@/server/frames/executor", () => ({ runFrameTurn: mocks.runFrameTurn }));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: vi.fn() }));
vi.mock("@/server/eventBus", () => ({
  getEventBus: () => ({ publish: vi.fn() }),
  createEvent: vi.fn(),
}));

import { POST } from "../route";

const SESSION_ID = "s1";
const REQUEST_ID = "00000000-0000-4000-8000-000000000002";

function frame(turn: number, narration: string): GameFrame {
  return {
    id: `frame-${turn}`,
    sessionId: SESSION_ID,
    turn,
    sceneType: "exploration",
    location: null,
    image: { url: null, status: "none" },
    narration,
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
  };
}

/** A session whose frame counter is `frameTurn`, optionally with a stored last frame. */
function sessionAt(frameTurn: number | undefined, lastFrame?: GameFrame) {
  const session = createEmptySession(SESSION_ID, "Fixture");
  session.worldState = {
    ...(session.worldState ?? {}),
    ...(frameTurn === undefined ? {} : { frameTurn }),
    ...(lastFrame ? { lastFrame } : {}),
  };
  return session;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(sessionAt(undefined));
  mocks.register.mockResolvedValue({ kind: "created", request: {} });
  mocks.tryClaim.mockResolvedValue({ kind: "acquired", request: {} });
  mocks.complete.mockResolvedValue(undefined);
  mocks.settle.mockResolvedValue(undefined);
  const next = frame(1, "Fog on the wharf.");
  mocks.runFrameTurn.mockResolvedValue({ frame: next, beats: [next] });
});

async function postTurn(body: Record<string, unknown>): Promise<Response> {
  const token = await issueSessionToken({
    sessionId: SESSION_ID,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return POST(
    new Request(`http://localhost/api/sessions/${SESSION_ID}/frame/turn`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: JSON.stringify({ requestId: REQUEST_ID, expectedTurn: 0, ...body }),
    }),
    { params: Promise.resolve({ sessionId: SESSION_ID }) }
  );
}

describe("body", () => {
  it("rejects a body with both text and opening with 400, before the ledger or the executor", async () => {
    const response = await postTurn({ text: "Look around", opening: true });

    expect(response.status).toBe(400);
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });

  it("rejects a body with neither text nor opening with 400", async () => {
    const response = await postTurn({});

    expect(response.status).toBe(400);
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });

  it("rejects opening: false with 400", async () => {
    const response = await postTurn({ opening: false });

    expect(response.status).toBe(400);
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });

  it("rejects an opening turn with an actionId with 400", async () => {
    const response = await postTurn({ opening: true, actionId: "climb" });

    expect(response.status).toBe(400);
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });
});

describe("opening: true", () => {
  it("runs the opening turn on a fresh session", async () => {
    const response = await postTurn({ opening: true });

    expect(response.status).toBe(200);
    expect(mocks.runFrameTurn).toHaveBeenCalledTimes(1);
    expect(mocks.runFrameTurn.mock.calls[0][1]).toEqual({ opening: true });
  });

  it("still passes a text turn through as text", async () => {
    const response = await postTurn({ text: "Look around" });

    expect(response.status).toBe(200);
    expect(mocks.runFrameTurn.mock.calls[0][1]).toEqual({ text: "Look around" });
  });

  it("returns 409 on a session past turn 0, without running the turn", async () => {
    mocks.getSession.mockResolvedValue(sessionAt(3, frame(3, "The bells ring.")));

    const response = await postTurn({ opening: true, expectedTurn: 3 });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_ALREADY_OPENED" });
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("returns 409 on a turn-0 session that already has narration", async () => {
    mocks.getSession.mockResolvedValue(sessionAt(0, frame(0, "Already framed.")));

    const response = await postTurn({ opening: true });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_ALREADY_OPENED" });
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });
});
