/**
 * The routes that play a turn require this session's identity cookie
 * (#1039): POST /frame/turn, GET /frame/turn/:requestId and
 * POST /frame/turn/decision answer a missing cookie, or one issued for
 * another session, with the history route's no-store 401 — before a ledger
 * request is registered or read and before the session is looked up.
 *
 * The real `requireSession` and real signed tokens; the ledger and the
 * session store are spies that must never be reached.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getLedger: vi.fn(),
  register: vi.fn(),
  get: vi.fn(),
  inspect: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: mocks.getSession }),
  getFrameTurnRequestManager: () => {
    mocks.getLedger();
    return { register: mocks.register, get: mocks.get, inspect: mocks.inspect };
  },
}));
vi.mock("@/server/frames/executor", () => ({ runFrameTurn: vi.fn() }));
vi.mock("@/server/frames/decision", () => ({ runFrameDecision: vi.fn() }));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: vi.fn() }));

import { POST as postTurn } from "../route";
import { GET as getTurnStatus } from "../[requestId]/route";
import { POST as postDecision } from "../decision/route";

const NO_STORE = "no-store, max-age=0";
const SESSION_ID = "s1";
const REQUEST_ID = "00000000-0000-4000-8000-000000000001";

async function cookieFor(sessionId: string): Promise<string> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

/** No cookie at all, or a valid cookie for a different session. */
const CASES: Array<[string, () => Promise<Record<string, string>>]> = [
  ["no session cookie", async () => ({})],
  ["another session's cookie", async () => ({ cookie: await cookieFor("other-session") })],
];

const ROUTES: Array<[string, (headers: Record<string, string>) => Promise<Response>]> = [
  [
    "POST /frame/turn",
    (headers) =>
      postTurn(
        new Request(`http://localhost/api/sessions/${SESSION_ID}/frame/turn`, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify({ requestId: REQUEST_ID, text: "Look around", expectedTurn: 0 }),
        }),
        { params: Promise.resolve({ sessionId: SESSION_ID }) }
      ),
  ],
  [
    "GET /frame/turn/:requestId",
    (headers) =>
      getTurnStatus(
        new Request(`http://localhost/api/sessions/${SESSION_ID}/frame/turn/${REQUEST_ID}`, {
          headers,
        }),
        { params: Promise.resolve({ sessionId: SESSION_ID, requestId: REQUEST_ID }) }
      ),
  ],
  [
    "POST /frame/turn/decision",
    (headers) =>
      postDecision(
        new Request(`http://localhost/api/sessions/${SESSION_ID}/frame/turn/decision`, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify({ requestId: REQUEST_ID, decisionId: "d1", choice: "accept" }),
        }),
        { params: Promise.resolve({ sessionId: SESSION_ID }) }
      ),
  ],
];

beforeEach(() => vi.clearAllMocks());

describe.each(ROUTES)("%s requires the session identity cookie", (_name, call) => {
  it.each(CASES)("answers %s with a no-store 401 and touches nothing", async (_case, headers) => {
    const response = await call(await headers());

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Not authenticated" });
    expect(mocks.getLedger).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.inspect).not.toHaveBeenCalled();
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("lets a request with this session's cookie past the check", async () => {
    mocks.getSession.mockResolvedValue(null);
    mocks.inspect.mockResolvedValue(null);

    const response = await call({ cookie: await cookieFor(SESSION_ID) });

    // Unknown session / request: the 404 proves the handler ran past auth.
    expect(response.status).toBe(404);
  });
});
