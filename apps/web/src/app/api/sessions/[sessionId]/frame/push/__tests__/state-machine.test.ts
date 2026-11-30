/**
 * POST /frame/push's durable-lease state machine (#1065 item 4): the lock
 * is taken as a "push" operation, heartbeated every 15 s while the push
 * runs, released on success, and turned into a recovery hold when the push
 * stops after execution began.
 *
 * The real `requireSession` and real signed tokens; the ledger, the session
 * store and the push runner are spies. The admission module is replaced so
 * `withFrameMutation` runs its callback directly.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrameTurnLedgerError } from "@mythxengine/storage";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";
import { FrameRequestError } from "@/server/frames/admission";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(),
  heartbeat: vi.fn(),
  requireRecovery: vi.fn(),
  runFramePush: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: mocks.getSession }),
  getFrameTurnRequestManager: () => ({
    tryAcquireSessionLock: mocks.acquire,
    releaseSessionLock: mocks.release,
    heartbeatSessionLock: mocks.heartbeat,
    requireSessionRecovery: mocks.requireRecovery,
  }),
  createSqliteToolContext: () => ({}),
}));
vi.mock("@/server/frames/push", () => ({
  runFramePush: mocks.runFramePush,
  FramePushError: class FramePushError extends Error {
    constructor(
      message: string,
      public readonly status: number
    ) {
      super(message);
    }
  },
}));
vi.mock("@/server/frames/admission", () => ({
  FrameRequestError: class FrameRequestError extends Error {
    constructor(
      message: string,
      public readonly status: number,
      public readonly code: string
    ) {
      super(message);
    }
  },
  withFrameMutation: (_sessionId: string, fn: () => Promise<unknown>) => fn(),
}));

import { POST } from "../route";

const SESSION_ID = "s1";
const FRAME = { id: "frame-2", turn: 2 };

type PushOptions = { onExecutionStart?: () => void };
type AcquireInput = {
  sessionId: string;
  operationId: string;
  ownerToken: string;
  operationType: string;
};

let cookie: string;

async function cookieFor(sessionId: string): Promise<string> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

const push = () =>
  POST(
    new Request(`http://localhost/api/sessions/${SESSION_ID}/frame/push`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ frameId: "frame-1" }),
    }),
    { params: Promise.resolve({ sessionId: SESSION_ID }) }
  );

/** The operationId and ownerToken the route took the lock with. */
function lease(): { operationId: string; ownerToken: string } {
  expect(mocks.acquire).toHaveBeenCalledTimes(1);
  const [input] = mocks.acquire.mock.calls[0] as [AcquireInput];
  return { operationId: input.operationId, ownerToken: input.ownerToken };
}

/** A push that marks execution as begun, then settles as `settle` says. */
function pushThatStarts(settle: () => Promise<unknown>) {
  mocks.runFramePush.mockImplementation(
    async (_s: string, _f: string, _ctx: unknown, options: PushOptions) => {
      options.onExecutionStart?.();
      return settle();
    }
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  cookie = await cookieFor(SESSION_ID);
  mocks.getSession.mockResolvedValue({ id: SESSION_ID });
  mocks.acquire.mockResolvedValue(true);
  mocks.release.mockResolvedValue(true);
  mocks.heartbeat.mockResolvedValue(true);
  mocks.requireRecovery.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("POST /frame/push durable lease", () => {
  it("answers a refused lock with 409 FRAME_BUSY and never runs the push", async () => {
    mocks.acquire.mockResolvedValue(false);

    const response = await push();

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_BUSY" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.runFramePush).not.toHaveBeenCalled();
    expect(mocks.release).not.toHaveBeenCalled();
    expect(mocks.requireRecovery).not.toHaveBeenCalled();
  });

  it("takes a push lease, runs the push, releases the same lease and returns the frame", async () => {
    pushThatStarts(async () => FRAME);

    const response = await push();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ frame: FRAME });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.acquire).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: SESSION_ID, operationType: "push" })
    );
    const { operationId, ownerToken } = lease();
    expect(operationId).toMatch(/^push:/);
    expect(ownerToken).toEqual(expect.any(String));
    expect(mocks.runFramePush).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledWith(operationId, ownerToken);
    expect(mocks.requireRecovery).not.toHaveBeenCalled();
  });

  it("heartbeats the lease every 15 s while the push runs, survives a failed heartbeat, and stops after the response", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.heartbeat.mockRejectedValueOnce(new Error("db locked")).mockResolvedValue(true);

    let finish: (frame: typeof FRAME) => void = () => {};
    let started: () => void = () => {};
    const running = new Promise<void>((resolve) => (started = resolve));
    pushThatStarts(() => {
      started();
      return new Promise((resolve) => (finish = resolve));
    });

    const pending = push();
    await running;
    const { operationId, ownerToken } = lease();
    expect(mocks.heartbeat).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(15_000);
    expect(mocks.heartbeat).toHaveBeenCalledTimes(1);
    expect(mocks.heartbeat).toHaveBeenLastCalledWith(operationId, ownerToken);
    // The rejected heartbeat is logged and swallowed.
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(`heartbeat failed for ${operationId}`),
      expect.any(Error)
    );

    await vi.advanceTimersByTimeAsync(15_000);
    expect(mocks.heartbeat).toHaveBeenCalledTimes(2);
    expect(mocks.heartbeat).toHaveBeenLastCalledWith(operationId, ownerToken);

    finish(FRAME);
    const response = await pending;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ frame: FRAME });

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.heartbeat).toHaveBeenCalledTimes(2);
  });

  it("clears the heartbeat when the push fails", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    pushThatStarts(async () => {
      throw new Error("boom");
    });

    await push();

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.heartbeat).not.toHaveBeenCalled();
  });

  it("treats a lease lost at release as an uncertain outcome, not a success", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    pushThatStarts(async () => FRAME);
    mocks.release.mockResolvedValue(false);

    const response = await push();

    // The push executed, so losing the lease routes through the recovery
    // hold: FRAME_RECOVERY_REQUIRED, which the route answers with 500.
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      code: "FRAME_RECOVERY_REQUIRED",
      recoveryRequired: true,
    });
    const { operationId, ownerToken } = lease();
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.requireRecovery).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: SESSION_ID,
        operationId,
        ownerToken,
        code: "PUSH_OUTCOME_UNCERTAIN",
      })
    );
  });

  it("places a PUSH_OUTCOME_UNCERTAIN recovery hold when the push throws after execution began", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const cause = new Error("stress write failed");
    pushThatStarts(async () => {
      throw cause;
    });

    const response = await push();

    const { operationId, ownerToken } = lease();
    expect(mocks.requireRecovery).toHaveBeenCalledTimes(1);
    expect(mocks.requireRecovery).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: SESSION_ID,
        operationId,
        ownerToken,
        code: "PUSH_OUTCOME_UNCERTAIN",
      })
    );
    // The hold keeps the lease: it is not released.
    expect(mocks.release).not.toHaveBeenCalled();
    // The route answers a recovery hold with 500 FRAME_RECOVERY_REQUIRED
    // (like /frame/turn), not 409; the page keys off the code.
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      code: "FRAME_RECOVERY_REQUIRED",
      recoveryRequired: true,
    });
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("recovery required"), cause);
  });

  it("answers 409 when the ledger itself refuses the recovery hold", async () => {
    pushThatStarts(async () => {
      throw new Error("stress write failed");
    });
    mocks.requireRecovery.mockRejectedValue(new FrameTurnLedgerError("claim lost", "CLAIM_LOST"));

    const response = await push();

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "claim lost",
      code: "CLAIM_LOST",
      recoveryRequired: true,
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it("releases the lease and maps a FrameRequestError thrown before execution began", async () => {
    mocks.runFramePush.mockRejectedValue(
      new FrameRequestError("Session not found", 404, "SESSION_NOT_FOUND")
    );

    const response = await push();

    const { operationId, ownerToken } = lease();
    expect(mocks.requireRecovery).not.toHaveBeenCalled();
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledWith(operationId, ownerToken);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: "Session not found",
      code: "SESSION_NOT_FOUND",
    });
  });

  it("releases the lease and answers 500 for an unexpected error before execution began", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.runFramePush.mockRejectedValue(new Error("db gone"));

    const response = await push();

    const { operationId, ownerToken } = lease();
    expect(mocks.requireRecovery).not.toHaveBeenCalled();
    expect(mocks.release).toHaveBeenCalledWith(operationId, ownerToken);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Frame push failed" });
  });

  it("answers an unexpected error with a fixed 500 message, logs it, and never leaks its detail", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const cause = new Error("secret detail");
    mocks.runFramePush.mockRejectedValue(cause);

    const response = await push();

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();
    expect(text).not.toContain("secret detail");
    expect(JSON.parse(text)).toEqual({ error: "Frame push failed" });
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("push failed"), cause);
  });
});
