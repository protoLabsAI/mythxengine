/**
 * POST /frame/turn carries the stakes-confirm policy and the clicked
 * suggestion (#577 S4, C4): `stakesConfirm` defaults to "desperate", an
 * `actionId` counts as staked only when it names an action with a stakes
 * position in the stored last frame, and both fields are part of the
 * request's operation hash.
 *
 * The real route, admission and signed session cookie; the executor and the
 * session store are stubs, and the ledger stub keeps the real ledger's
 * duplicate rule (same requestId, different input hash → REQUEST_ID_CONFLICT).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptySession, type GameFrame, type SuggestedAction } from "@mythxengine/types";
import { FrameTurnLedgerError } from "@mythxengine/storage";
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

function frame(actions: SuggestedAction[] = []): GameFrame {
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
    actions,
    allowFreeText: true,
    hints: [],
  };
}

const STAKED: SuggestedAction = {
  id: "climb",
  label: "Climb the wall",
  kind: "custom",
  stakes: { position: "desperate", effect: "standard" },
  disabled: false,
};
const STAKELESS: SuggestedAction = {
  id: "look",
  label: "Look around",
  kind: "custom",
  hint: "Kez — Wits",
  disabled: false,
};

/** A session at turn 0 whose stored last frame offers `actions`. */
function sessionWith(actions: SuggestedAction[]) {
  const session = createEmptySession(SESSION_ID, "Fixture");
  session.worldState = { ...(session.worldState ?? {}), lastFrame: frame(actions) };
  return session;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(sessionWith([STAKED, STAKELESS]));
  // Mirror FrameTurnRequestManager.register: a reused requestId with another
  // input hash is a conflict, the same hash a duplicate.
  const seen = new Map<string, string>();
  mocks.register.mockImplementation(async (input: { requestId: string; inputHash: string }) => {
    const previous = seen.get(input.requestId);
    if (previous === undefined) {
      seen.set(input.requestId, input.inputHash);
      return { kind: "created", request: {} };
    }
    if (previous !== input.inputHash) {
      throw new FrameTurnLedgerError(
        "That request id was already used for a different frame turn.",
        "REQUEST_ID_CONFLICT"
      );
    }
    return { kind: "duplicate", request: { status: "running" } };
  });
  mocks.tryClaim.mockResolvedValue({ kind: "acquired", request: {} });
  mocks.complete.mockResolvedValue(undefined);
  const next = frame();
  mocks.runFrameTurn.mockResolvedValue({ frame: next, beats: [next] });
});

async function postTurn(extra: Record<string, unknown> = {}): Promise<Response> {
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
      body: JSON.stringify({
        requestId: REQUEST_ID,
        text: "Climb the wall",
        expectedTurn: 0,
        ...extra,
      }),
    }),
    { params: Promise.resolve({ sessionId: SESSION_ID }) }
  );
}

function turnOptions(): { stakesConfirm?: unknown; staked?: unknown } {
  expect(mocks.runFrameTurn).toHaveBeenCalledTimes(1);
  return mocks.runFrameTurn.mock.calls[0][2];
}

describe("stakesConfirm", () => {
  it("rejects an invalid policy with 400 before the ledger or the executor", async () => {
    const response = await postTurn({ stakesConfirm: "sometimes" });

    expect(response.status).toBe(400);
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });

  it('defaults to "desperate" when omitted', async () => {
    const response = await postTurn();

    expect(response.status).toBe(200);
    expect(turnOptions()).toMatchObject({ stakesConfirm: "desperate", staked: false });
  });

  it.each(["always", "desperate", "off"] as const)("passes %s through", async (policy) => {
    const response = await postTurn({ stakesConfirm: policy });

    expect(response.status).toBe(200);
    expect(turnOptions().stakesConfirm).toBe(policy);
  });

  it("keeps pausing for decisions alongside the stakes options", async () => {
    await postTurn({ stakesConfirm: "always" });

    expect(turnOptions()).toMatchObject({ pauseForDecisions: true, stakesConfirm: "always" });
  });
});

describe("actionId", () => {
  it("passes staked=true for an action with a stakes position in the last frame", async () => {
    const response = await postTurn({ actionId: "climb" });

    expect(response.status).toBe(200);
    expect(turnOptions().staked).toBe(true);
  });

  it("passes staked=false for an unknown actionId", async () => {
    const response = await postTurn({ actionId: "forged-chip" });

    expect(response.status).toBe(200);
    expect(turnOptions().staked).toBe(false);
  });

  it("passes staked=false for a suggestion without a stakes position", async () => {
    await postTurn({ actionId: "look" });

    expect(turnOptions().staked).toBe(false);
  });

  it("passes staked=false when the session has no stored last frame", async () => {
    mocks.getSession.mockResolvedValue(createEmptySession(SESSION_ID, "Fixture"));

    await postTurn({ actionId: "climb" });

    expect(turnOptions().staked).toBe(false);
  });

  it("rejects an empty actionId with 400", async () => {
    const response = await postTurn({ actionId: "" });

    expect(response.status).toBe(400);
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });

  it("still rejects unknown body fields (strict)", async () => {
    const response = await postTurn({ staked: true });

    expect(response.status).toBe(400);
    expect(mocks.runFrameTurn).not.toHaveBeenCalled();
  });
});

describe("operation hash", () => {
  it("refuses the same requestId with a different stakesConfirm as a conflicting duplicate", async () => {
    expect((await postTurn({ stakesConfirm: "desperate" })).status).toBe(200);

    const response = await postTurn({ stakesConfirm: "off" });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "REQUEST_ID_CONFLICT" });
    expect(mocks.runFrameTurn).toHaveBeenCalledTimes(1);
  });

  it("refuses the same requestId with a different actionId as a conflicting duplicate", async () => {
    expect((await postTurn({ actionId: "climb" })).status).toBe(200);

    const response = await postTurn({ actionId: "look" });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "REQUEST_ID_CONFLICT" });
  });

  it("treats an omitted stakesConfirm and an explicit default as the same operation", async () => {
    expect((await postTurn()).status).toBe(200);

    const response = await postTurn({ stakesConfirm: "desperate" });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_REQUEST_RUNNING" });
  });
});
