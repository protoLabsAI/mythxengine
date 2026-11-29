/**
 * POST /frame/push requires this session's identity cookie (#1039): a
 * missing cookie, or one issued for another session, gets the no-store 401
 * before the body is read, the durable lease is taken or the session is
 * looked up.
 *
 * The real `requireSession` and real signed tokens; the ledger, the session
 * store and the push runner are spies.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getLedger: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(),
  heartbeat: vi.fn(),
  requireRecovery: vi.fn(),
  runFramePush: vi.fn(),
  createContext: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: mocks.getSession }),
  getFrameTurnRequestManager: () => {
    mocks.getLedger();
    return {
      tryAcquireSessionLock: mocks.acquire,
      releaseSessionLock: mocks.release,
      heartbeatSessionLock: mocks.heartbeat,
      requireSessionRecovery: mocks.requireRecovery,
    };
  },
  createSqliteToolContext: (...args: unknown[]) => {
    mocks.createContext(...args);
    return {};
  },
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

const NO_STORE = "no-store, max-age=0";
const SESSION_ID = "s1";

async function cookieFor(sessionId: string): Promise<string> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

const push = (
  headers: Record<string, string>,
  body: string = JSON.stringify({ frameId: "frame-1" })
) =>
  POST(
    new Request(`http://localhost/api/sessions/${SESSION_ID}/frame/push`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body,
    }),
    { params: Promise.resolve({ sessionId: SESSION_ID }) }
  );

const CASES: Array<[string, () => Promise<Record<string, string>>]> = [
  ["no session cookie", async () => ({})],
  ["another session's cookie", async () => ({ cookie: await cookieFor("other-session") })],
];

beforeEach(() => vi.clearAllMocks());

describe("POST /frame/push requires the session identity cookie", () => {
  it.each(CASES)("answers %s with a no-store 401 and touches nothing", async (_case, headers) => {
    const response = await push(await headers());

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Not authenticated" });
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.getLedger).not.toHaveBeenCalled();
    expect(mocks.acquire).not.toHaveBeenCalled();
    expect(mocks.createContext).not.toHaveBeenCalled();
    expect(mocks.runFramePush).not.toHaveBeenCalled();
  });

  it("runs the push for a request with this session's cookie", async () => {
    const frame = { id: "frame-1", turn: 1 };
    mocks.getSession.mockResolvedValue({ id: SESSION_ID });
    mocks.acquire.mockResolvedValue(true);
    mocks.release.mockResolvedValue(true);
    mocks.runFramePush.mockResolvedValue(frame);

    const response = await push({ cookie: await cookieFor(SESSION_ID) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ frame });
    expect(mocks.runFramePush).toHaveBeenCalledWith(
      SESSION_ID,
      "frame-1",
      expect.objectContaining({ sessionId: SESSION_ID }),
      expect.any(Object)
    );
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });
});

describe("POST /frame/push early rejections are no-store", () => {
  it.each([
    ["a malformed JSON body", "{not json"],
    ["a body without frameId", JSON.stringify({})],
    ["a body with an unknown key", JSON.stringify({ frameId: "frame-1", extra: true })],
  ])("answers %s with a no-store 400 before the session is looked up", async (_case, body) => {
    const response = await push({ cookie: await cookieFor(SESSION_ID) }, body);

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Invalid request body" });
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.acquire).not.toHaveBeenCalled();
    expect(mocks.runFramePush).not.toHaveBeenCalled();
  });

  it("answers a missing session with a no-store 404 and takes no lease", async () => {
    mocks.getSession.mockResolvedValue(null);

    const response = await push({ cookie: await cookieFor(SESSION_ID) });

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Session not found" });
    expect(mocks.acquire).not.toHaveBeenCalled();
    expect(mocks.runFramePush).not.toHaveBeenCalled();
  });
});
