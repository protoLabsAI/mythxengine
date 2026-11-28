/**
 * POST /frame/turn turns DECIDE pauses on (#863 Phase 1, W3b): every turn it
 * runs asks the executor to pause on a push or resist offer, so the play
 * page can answer it through POST /frame/turn/decision.
 *
 * The real route, admission and signed session cookie; the executor, the
 * ledger and the session store are stubs.
 */
import { beforeEach, expect, it, vi } from "vitest";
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
const REQUEST_ID = "00000000-0000-4000-8000-000000000001";

function frame(): GameFrame {
  return {
    id: "frame-1",
    sessionId: SESSION_ID,
    turn: 1,
    sceneType: "exploration",
    location: null,
    image: { url: null, status: "none" },
    narration: "",
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(createEmptySession(SESSION_ID, "Fixture"));
  mocks.register.mockResolvedValue({ kind: "created", request: {} });
  mocks.tryClaim.mockResolvedValue({ kind: "acquired", request: {} });
  mocks.complete.mockResolvedValue(undefined);
  const paused = frame();
  mocks.runFrameTurn.mockResolvedValue({ frame: paused, beats: [paused] });
});

async function postTurn(): Promise<Response> {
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
      body: JSON.stringify({ requestId: REQUEST_ID, text: "Climb the wall", expectedTurn: 0 }),
    }),
    { params: Promise.resolve({ sessionId: SESSION_ID }) }
  );
}

it("asks runFrameTurn to pause for decisions", async () => {
  const response = await postTurn();

  expect(response.status).toBe(200);
  expect(mocks.runFrameTurn).toHaveBeenCalledTimes(1);
  expect(mocks.runFrameTurn).toHaveBeenCalledWith(
    SESSION_ID,
    { text: "Climb the wall" },
    expect.objectContaining({ pauseForDecisions: true, requestId: REQUEST_ID })
  );
});

it("marks a successful turn response no-store", async () => {
  const response = await postTurn();

  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
});

it("marks a replayed turn response no-store as well as replayed", async () => {
  const done = frame();
  mocks.register.mockResolvedValue({
    kind: "duplicate",
    request: { status: "completed", frame: { frame: done, beats: [done] } },
  });

  const response = await postTurn();

  expect(response.status).toBe(200);
  expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  expect(response.headers.get("x-frame-request-replayed")).toBe("true");
  expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
  expect(await response.json()).toMatchObject({ requestId: REQUEST_ID, replayed: true });
});
