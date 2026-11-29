import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEmptySession,
  type FrameAwaiting,
  type GameFrame,
  type PendingTurn,
  type PendingTurnAnswer,
} from "@mythxengine/types";
import {
  assertFrameDecision,
  FrameRequestError,
  withFrameMutation,
  type FrameDecisionChoice,
} from "../admission";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  turn: vi.fn(),
  push: vi.fn(),
  remember: vi.fn(),
  register: vi.fn(),
  tryClaim: vi.fn(),
  heartbeat: vi.fn(),
  complete: vi.fn(),
  settle: vi.fn(),
  releaseToQueue: vi.fn(),
  tryAcquireSessionLock: vi.fn(),
  releaseSessionLock: vi.fn(),
  heartbeatSessionLock: vi.fn(),
  requireSessionRecovery: vi.fn(),
  runTool: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("@/lib/session-auth", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: mocks.get }),
  createSqliteToolContext: () => ({ sessions: {} }),
  getFrameTurnRequestManager: () => ({
    register: mocks.register,
    tryClaim: mocks.tryClaim,
    heartbeat: mocks.heartbeat,
    complete: mocks.complete,
    settle: mocks.settle,
    releaseToQueue: mocks.releaseToQueue,
    tryAcquireSessionLock: mocks.tryAcquireSessionLock,
    releaseSessionLock: mocks.releaseSessionLock,
    heartbeatSessionLock: mocks.heartbeatSessionLock,
    requireSessionRecovery: mocks.requireSessionRecovery,
    runTool: mocks.runTool,
  }),
}));
vi.mock("@/server/frames/executor", () => ({ runFrameTurn: mocks.turn }));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: mocks.remember }));
vi.mock("@/server/frames/push", () => ({
  runFramePush: mocks.push,
  FramePushError: class extends Error {},
}));
import { POST as turn } from "@/app/api/sessions/[sessionId]/frame/turn/route";
import { POST as push } from "@/app/api/sessions/[sessionId]/frame/push/route";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function request(body: unknown, signal?: AbortSignal): Request {
  const withRequestId =
    body &&
    typeof body === "object" &&
    "text" in body &&
    "expectedTurn" in body &&
    !("requestId" in body)
      ? { requestId: crypto.randomUUID(), ...body }
      : body;
  return new Request("http://localhost/api/frame", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(withRequestId),
    signal,
  });
}
const params = (sessionId = "s1") => ({ params: Promise.resolve({ sessionId }) });
const intent = { text: "Look around", expectedTurn: 3 };

function gameFrame(id: string, turn: number, extra: Partial<GameFrame> = {}): GameFrame {
  return {
    id,
    sessionId: "s1",
    turn,
    sceneType: "exploration",
    location: "Harbor",
    image: { status: "none", url: null },
    narration: "",
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    hints: [],
    allowFreeText: true,
    ...extra,
  };
}

const nextFrame = gameFrame("next-frame", 4, { beatKind: "narration", narration: "Gulls." });
const nextBeats = [gameFrame("next-frame-b0", 4, { beatKind: "outcome" }), nextFrame];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (id: string) => ({
    ...createEmptySession(id, "Test"),
    worldState: { frameTurn: 3 },
  }));
  mocks.turn.mockResolvedValue({ frame: nextFrame, beats: nextBeats });
  mocks.push.mockImplementation(
    async (
      _sessionId: string,
      _frameId: string,
      _ctx: unknown,
      options?: { onExecutionStart?: () => void }
    ) => {
      options?.onExecutionStart?.();
      return { id: "current-frame", turn: 3 };
    }
  );
  mocks.register.mockImplementation(async (input: { requestId: string; sessionId: string }) => ({
    kind: "created",
    request: { ...input, status: "queued" },
  }));
  mocks.tryClaim.mockImplementation(async (requestId: string) => ({
    kind: "acquired",
    request: { requestId, status: "active" },
  }));
  mocks.heartbeat.mockResolvedValue(true);
  mocks.complete.mockResolvedValue(undefined);
  mocks.settle.mockResolvedValue(true);
  mocks.releaseToQueue.mockResolvedValue(true);
  mocks.tryAcquireSessionLock.mockResolvedValue(true);
  mocks.releaseSessionLock.mockResolvedValue(true);
  mocks.heartbeatSessionLock.mockResolvedValue(true);
  mocks.requireSessionRecovery.mockResolvedValue(true);
  mocks.requireSession.mockImplementation(async (_request: Request, sessionId: string) => ({
    identity: { sessionId, isHost: true },
  }));
});

describe("frame mutation HTTP admission", () => {
  it("excludes another turn and a push while one turn owns the session", async () => {
    const started = deferred<void>();
    const finish = deferred<{ frame: GameFrame; beats: GameFrame[] }>();
    mocks.turn.mockImplementationOnce(() => {
      started.resolve();
      return finish.promise;
    });
    const first = turn(request(intent), params());
    await started.promise;
    const yielded = deferred<void>();
    mocks.releaseToQueue.mockImplementation(() => {
      yielded.resolve();
      return Promise.resolve(true);
    });
    const second = turn(request(intent), params());
    await yielded.promise;
    try {
      const response = await push(request({ frameId: "current-frame" }), params());
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_BUSY" });
      expect(mocks.turn).toHaveBeenCalledTimes(1);
      expect(mocks.push).not.toHaveBeenCalled();
      expect((await turn(request(intent), params("s2"))).status).toBe(200);
    } finally {
      finish.resolve({ frame: nextFrame, beats: nextBeats });
      expect((await first).status).toBe(200);
    }
    mocks.get.mockImplementation(async (id: string) => ({
      ...createEmptySession(id, "Test"),
      worldState: { frameTurn: id === "s1" ? 4 : 3 },
    }));
    expect((await second).status).toBe(409);
    expect(mocks.turn).toHaveBeenCalledTimes(2); // s1 owner + independent s2 only
  });

  it("excludes a turn and second push while a push owns the session", async () => {
    const started = deferred<void>();
    const finish = deferred<object>();
    mocks.push.mockImplementationOnce(() => {
      started.resolve();
      return finish.promise;
    });
    const first = push(request({ frameId: "current-frame" }), params());
    await started.promise;
    const turnAfterPush = turn(request(intent), params());
    await vi.waitFor(() => expect(mocks.releaseToQueue).toHaveBeenCalled());
    try {
      expect((await push(request({ frameId: "current-frame" }), params())).status).toBe(409);
      expect(mocks.turn).not.toHaveBeenCalled();
      expect(mocks.push).toHaveBeenCalledExactlyOnceWith(
        "s1",
        "current-frame",
        expect.objectContaining({ sessionId: "s1" }),
        expect.objectContaining({ onExecutionStart: expect.any(Function) })
      );
    } finally {
      finish.resolve({ id: "current-frame" });
      await first;
    }
    expect((await turnAfterPush).status).toBe(200);
  });

  it("rejects obsolete turn numbers before executor side effects", async () => {
    const response = await turn(request({ ...intent, expectedTurn: 2 }), params());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_STALE" });
    expect(mocks.turn).not.toHaveBeenCalled();
    expect((await turn(request(intent), params())).status).toBe(200);
  });

  it("accepts the initial turn only at revision zero and trims input", async () => {
    mocks.get.mockResolvedValue(createEmptySession("s1", "Fresh"));
    expect((await turn(request({ text: "  Begin  ", expectedTurn: 0 }), params())).status).toBe(
      200
    );
    expect(mocks.turn).toHaveBeenCalledExactlyOnceWith(
      "s1",
      { text: "Begin" },
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        requestId: expect.any(String),
        executeTool: expect.any(Function),
      })
    );
  });

  it("responds with the turn's beats and stores them in the ledger", async () => {
    const response = await turn(request(intent), params());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      frame: nextFrame,
      beats: nextBeats,
      requestId: expect.any(String),
    });
    expect(mocks.complete).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.any(String), {
      frame: nextFrame,
      beats: nextBeats,
    });
  });

  it("replays a completed request response without executing or scheduling twice", async () => {
    const completedFrame = gameFrame("already-committed", 4, { beatKind: "narration" });
    const completedBeats = [
      gameFrame("already-committed-b0", 4, { beatKind: "outcome" }),
      completedFrame,
    ];
    mocks.register.mockResolvedValueOnce({
      kind: "duplicate",
      request: { status: "completed", frame: { frame: completedFrame, beats: completedBeats } },
    });
    const response = await turn(request(intent), params());
    expect(response.status).toBe(200);
    expect(response.headers.get("x-frame-request-replayed")).toBe("true");
    expect(await response.json()).toMatchObject({
      frame: completedFrame,
      beats: completedBeats,
      replayed: true,
    });
    expect(mocks.turn).not.toHaveBeenCalled();
    expect(mocks.remember).not.toHaveBeenCalled();
  });

  it("keeps recovery visible when a quarantined queued request retries", async () => {
    mocks.register.mockResolvedValueOnce({
      kind: "duplicate",
      request: {
        status: "cancelled",
        errorCode: "SESSION_RECOVERY_REQUIRED",
        errorMessage: "A prior frame mutation requires recovery.",
      },
    });
    const response = await turn(request(intent), params());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "SESSION_RECOVERY_REQUIRED",
      recoveryRequired: true,
    });
    expect(mocks.turn).not.toHaveBeenCalled();
  });

  it("cancels a disconnected queued request before executor effects", async () => {
    const controller = new AbortController();
    controller.abort();
    const response = await turn(request(intent, controller.signal), params());
    expect(response.status).toBe(499);
    expect(mocks.turn).not.toHaveBeenCalled();
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      "cancelled",
      expect.objectContaining({ effectsMayHaveCommitted: false })
    );
  });

  it("propagates disconnect to an active turn and requires recovery without replay", async () => {
    const controller = new AbortController();
    const started = deferred<void>();
    mocks.turn.mockImplementationOnce(
      (_sessionId: string, _input: unknown, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          started.resolve();
          options.signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        })
    );
    const responsePromise = turn(request(intent, controller.signal), params());
    await started.promise;
    controller.abort();
    const response = await responsePromise;
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      code: "FRAME_RECOVERY_REQUIRED",
      recoveryRequired: true,
    });
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      "recovery_required",
      expect.objectContaining({ effectsMayHaveCommitted: true })
    );
    expect(mocks.turn).toHaveBeenCalledTimes(1);
  });

  it("returns 404 for a missing session without invoking the executor", async () => {
    mocks.get.mockResolvedValue(null);
    expect((await turn(request(intent), params())).status).toBe(404);
    expect(mocks.turn).not.toHaveBeenCalled();
  });

  it.each([
    null,
    {},
    { text: "look" },
    { ...intent, text: "   " },
    { ...intent, expectedTurn: -1 },
    { ...intent, expectedTurn: 1.5 },
    { ...intent, expectedTurn: "3" },
    { ...intent, requestId: "not-a-uuid" },
    { ...intent, extra: true },
  ])("rejects invalid turn requests before admission: %j", async (body) => {
    expect((await turn(request(body), params())).status).toBe(400);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.turn).not.toHaveBeenCalled();
  });

  it.each([null, {}, { frameId: "" }, { frameId: "id", extra: true }])(
    "requires an explicit frame id for pushes: %j",
    async (body) => {
      expect((await push(request(body), params())).status).toBe(400);
      expect(mocks.push).not.toHaveBeenCalled();
    }
  );

  it("releases admission when execution or session loading rejects", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.turn.mockRejectedValueOnce(new Error("synthetic failure"));
      expect((await turn(request(intent), params())).status).toBe(500);
      mocks.get.mockRejectedValueOnce(new Error("synthetic read failure"));
      expect((await turn(request(intent), params())).status).toBe(500);
      expect((await turn(request(intent), params())).status).toBe(200);
    } finally {
      log.mockRestore();
    }
  });

  it("holds push recovery after execution starts or terminal lease release loses", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.push.mockImplementationOnce(
        async (
          _sessionId: string,
          _frameId: string,
          _ctx: unknown,
          options: { onExecutionStart: () => void }
        ) => {
          options.onExecutionStart();
          throw new Error("crashed after stress save");
        }
      );
      const crashed = await push(request({ frameId: "current-frame" }), params());
      expect(crashed.status).toBe(500);
      expect(await crashed.json()).toMatchObject({
        code: "FRAME_RECOVERY_REQUIRED",
        recoveryRequired: true,
      });
      expect(mocks.requireSessionRecovery).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: "s1",
          code: "PUSH_OUTCOME_UNCERTAIN",
        })
      );
      expect(mocks.releaseSessionLock).not.toHaveBeenCalled();

      mocks.push.mockImplementationOnce(
        async (
          _sessionId: string,
          _frameId: string,
          _ctx: unknown,
          options: { onExecutionStart: () => void }
        ) => {
          options.onExecutionStart();
          return { id: "current-frame", turn: 3 };
        }
      );
      mocks.releaseSessionLock.mockResolvedValueOnce(false);
      const lostAtCompletion = await push(request({ frameId: "current-frame" }), params());
      expect(lostAtCompletion.status).toBe(500);
      expect(await lostAtCompletion.json()).toMatchObject({ code: "FRAME_RECOVERY_REQUIRED" });
      expect(mocks.requireSessionRecovery).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it("keeps raw provider failures in server logs", async () => {
    const secret = "provider-response-FAKE_SECRET";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.turn.mockRejectedValueOnce(new Error(secret));
      const response = await turn(request(intent), params());
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain(secret);
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it("schedules one frame-memory pass per committed turn, and none otherwise", async () => {
    // The pass pages what the new frame sealed. It is keyed on the frame
    // (server/frames/memory.ts), but the route is where "committed" is
    // known, so the route is what decides whether a pass runs at all.
    expect((await turn(request(intent), params())).status).toBe(200);
    expect(mocks.remember).toHaveBeenCalledExactlyOnceWith("s1");

    // A retried request for the same turn is stale by then; so is a
    // rejected, failed or invalid one. None of them committed a frame.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.get.mockImplementation(async (id: string) => ({
        ...createEmptySession(id, "Test"),
        worldState: { frameTurn: 4 },
      }));
      expect((await turn(request(intent), params())).status).toBe(409);
      mocks.get.mockResolvedValueOnce(null);
      expect((await turn(request({ ...intent, expectedTurn: 4 }), params())).status).toBe(404);
      mocks.turn.mockRejectedValueOnce(new Error("synthetic failure"));
      expect((await turn(request({ ...intent, expectedTurn: 4 }), params())).status).toBe(500);
      expect((await turn(request({ text: "   ", expectedTurn: 4 }), params())).status).toBe(400);
      expect((await push(request({ frameId: "current-frame" }), params())).status).toBe(200);
    } finally {
      log.mockRestore();
    }
    expect(mocks.remember).toHaveBeenCalledTimes(1);
  });

  it("retains ownership across separately loaded module instances", async () => {
    const finish = deferred<void>();
    const owner = withFrameMutation("reload-session", () => finish.promise);
    vi.resetModules();
    const reloaded = await import("../admission");
    try {
      await expect(
        reloaded.withFrameMutation("reload-session", async () => {})
      ).rejects.toMatchObject({ code: "FRAME_BUSY" });
    } finally {
      finish.resolve();
      await owner;
    }
    await expect(reloaded.withFrameMutation("reload-session", async () => "ok")).resolves.toBe(
      "ok"
    );
    expect(new FrameRequestError("busy", 409, "FRAME_BUSY").status).toBe(409);
  });
});

describe("assertFrameDecision", () => {
  const pushOffer: FrameAwaiting = {
    kind: "push",
    decisionId: "d1",
    actorId: "hero",
    bonusDice: 1,
    stressCost: 2,
    bestReachableTier: "success",
    bestReachOdds: 0.5,
    traumaCertain: false,
  };
  const resistOffer: FrameAwaiting = {
    kind: "resist",
    decisionId: "d1",
    actorId: "hero",
    severity: "moderate",
    stressMin: 1,
    stressMax: 3,
    traumaCertain: false,
  };

  function pausedOn(awaiting: FrameAwaiting, answer?: PendingTurnAnswer) {
    const pendingTurn: PendingTurn = {
      turn: 4,
      phase: "decide",
      requestId: "r1",
      awaiting,
      beats: [gameFrame("b0", 4, { beatKind: "outcome", awaiting })],
      toolResults: [],
      ...(answer ? { answer } : {}),
    };
    const session = createEmptySession("s1", "Admission");
    session.worldState = { ...session.worldState, pendingTurn };
    return session;
  }

  function codeOf(run: () => unknown): string | undefined {
    try {
      run();
    } catch (error) {
      return error instanceof FrameRequestError ? error.code : "not-a-frame-error";
    }
    return undefined;
  }

  const pushResult = { toolCallId: "decision-d1", toolName: "push_roll", output: {} };
  const resistResult = { toolCallId: "decision-d1", toolName: "resist_consequence", output: {} };

  it.each<[FrameAwaiting, FrameDecisionChoice]>([
    [pushOffer, "accept"],
    [pushOffer, "push"],
    [resistOffer, "accept"],
    [resistOffer, "resist"],
  ])("a recorded accept on a %o offer may be answered with %s", (offer, choice) => {
    const session = pausedOn(offer, { choice: "accept" });
    expect(assertFrameDecision(session, "d1", choice).answer).toEqual({ choice: "accept" });
  });

  it("a recorded push takes only push", () => {
    const session = pausedOn(pushOffer, { choice: "push", toolResult: pushResult });
    expect(assertFrameDecision(session, "d1", "push").answer?.choice).toBe("push");
    expect(codeOf(() => assertFrameDecision(session, "d1", "accept"))).toBe(
      "FRAME_DECISION_MISMATCH"
    );
    expect(codeOf(() => assertFrameDecision(session, "d1", "resist"))).toBe(
      "FRAME_DECISION_MISMATCH"
    );
  });

  it("a recorded resist takes only resist", () => {
    const session = pausedOn(resistOffer, { choice: "resist", toolResult: resistResult });
    expect(assertFrameDecision(session, "d1", "resist").answer?.choice).toBe("resist");
    expect(codeOf(() => assertFrameDecision(session, "d1", "accept"))).toBe(
      "FRAME_DECISION_MISMATCH"
    );
    expect(codeOf(() => assertFrameDecision(session, "d1", "push"))).toBe(
      "FRAME_DECISION_MISMATCH"
    );
  });

  describe("a STAKES pause (#577 S4)", () => {
    const stakesConfirm = {
      kind: "stakes_confirm" as const,
      decisionId: "d1",
      actorId: "hero",
      attempt: "Leap the chasm",
      stakes: { position: "desperate" as const, effect: "standard" as const },
      traumaCertain: false,
    };
    function stakesPaused(answer?: PendingTurnAnswer) {
      const pendingTurn: PendingTurn = {
        turn: 4,
        phase: "stakes",
        requestId: "r1",
        awaiting: stakesConfirm,
        held: { toolCallId: "roll-1", toolName: "roll_test", input: { characterId: "hero" } },
        beats: [gameFrame("b0", 4, { beatKind: "stakes", awaiting: stakesConfirm })],
        toolResults: [],
        ...(answer ? { answer } : {}),
      };
      const session = createEmptySession("s1", "Admission");
      session.worldState = { ...session.worldState, pendingTurn };
      return session;
    }

    it("takes roll, and a recorded roll again", () => {
      expect(assertFrameDecision(stakesPaused(), "d1", "roll").phase).toBe("stakes");
      const rolled = stakesPaused({
        choice: "roll",
        toolResult: { toolCallId: "stakes-d1", toolName: "roll_test", output: {} },
      });
      expect(assertFrameDecision(rolled, "d1", "roll").answer?.choice).toBe("roll");
    });

    it.each<FrameDecisionChoice>(["push", "resist", "accept"])("refuses %s", (choice) => {
      expect(codeOf(() => assertFrameDecision(stakesPaused(), "d1", choice))).toBe(
        "FRAME_DECISION_MISMATCH"
      );
    });

    it("roll does not answer a push or resist offer, answered or not", () => {
      expect(codeOf(() => assertFrameDecision(pausedOn(pushOffer), "d1", "roll"))).toBe(
        "FRAME_DECISION_MISMATCH"
      );
      expect(codeOf(() => assertFrameDecision(pausedOn(resistOffer), "d1", "roll"))).toBe(
        "FRAME_DECISION_MISMATCH"
      );
      expect(
        codeOf(() => assertFrameDecision(pausedOn(pushOffer, { choice: "accept" }), "d1", "roll"))
      ).toBe("FRAME_DECISION_MISMATCH");
    });

    it("takes rethink while the held roll has not run", () => {
      expect(assertFrameDecision(stakesPaused(), "d1", "rethink").phase).toBe("stakes");
    });

    it("refuses rethink once the held roll ran: the dice are spent", () => {
      const rolled = stakesPaused({
        choice: "roll",
        toolResult: { toolCallId: "stakes-d1", toolName: "roll_test", output: {} },
      });
      expect(codeOf(() => assertFrameDecision(rolled, "d1", "rethink"))).toBe(
        "FRAME_DECISION_MISMATCH"
      );
    });

    it("rethink does not answer a push or resist offer, answered or not", () => {
      expect(codeOf(() => assertFrameDecision(pausedOn(pushOffer), "d1", "rethink"))).toBe(
        "FRAME_DECISION_MISMATCH"
      );
      expect(codeOf(() => assertFrameDecision(pausedOn(resistOffer), "d1", "rethink"))).toBe(
        "FRAME_DECISION_MISMATCH"
      );
      expect(
        codeOf(() =>
          assertFrameDecision(pausedOn(pushOffer, { choice: "accept" }), "d1", "rethink")
        )
      ).toBe("FRAME_DECISION_MISMATCH");
    });
  });

  it("a recorded accept still refuses a choice that does not answer the offer", () => {
    const session = pausedOn(pushOffer, { choice: "accept" });
    expect(codeOf(() => assertFrameDecision(session, "d1", "resist"))).toBe(
      "FRAME_DECISION_MISMATCH"
    );
  });
});
