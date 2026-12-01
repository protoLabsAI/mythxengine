import { beforeEach, describe, expect, it, vi } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const mocks = vi.hoisted(() => ({
  inspect: vi.fn(),
  resolve: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getFrameTurnRequestManager: () => ({
    inspectSessionRecovery: mocks.inspect,
    resolveSessionRecovery: mocks.resolve,
  }),
}));

import { GET, POST } from "../route";

const params = { params: Promise.resolve({ sessionId: "s1" }) };
const NO_STORE = "no-store, max-age=0";

async function cookieFor(sessionId: string): Promise<string> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

let sessionCookie = "";
const hold = {
  sessionId: "s1",
  operationId: "opaque-operation",
  operationType: "push",
  errorCode: "SECRET_CODE",
  errorMessage: "raw provider secret",
  effectsMayHaveCommitted: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:01.000Z",
};
const request = (body: unknown, cookie: string | null = sessionCookie) =>
  new Request("http://localhost/api/sessions/s1/frame/recovery", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
const statusRequest = (cookie: string | null = sessionCookie) =>
  new Request("http://localhost/api/sessions/s1/frame/recovery", {
    headers: cookie ? { cookie } : {},
  });
const review = {
  recoveryId: "opaque-operation",
  frameId: "frame-4",
  turn: 4,
  reviewToken: "opaque-reviewed-snapshot",
  reviewed: true,
};

beforeEach(async () => {
  vi.clearAllMocks();
  sessionCookie = await cookieFor("s1");
  mocks.inspect.mockResolvedValue(hold);
  mocks.resolve.mockResolvedValue("resolved");
});

describe("frame session recovery requires the session identity cookie", () => {
  const CASES: Array<[string, () => Promise<string | null>]> = [
    ["no session cookie", async () => null],
    ["another session's cookie", () => cookieFor("other-session")],
  ];

  it.each(CASES)("GET answers %s with a no-store 401", async (_case, cookie) => {
    const response = await GET(statusRequest(await cookie()), params);
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Not authenticated" });
    expect(mocks.inspect).not.toHaveBeenCalled();
  });

  it.each(CASES)("POST answers %s with a no-store 401", async (_case, cookie) => {
    const response = await POST(request(review, await cookie()), params);
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Not authenticated" });
    expect(mocks.resolve).not.toHaveBeenCalled();
  });
});

describe("frame session recovery", () => {
  it("returns only the safe, non-cacheable hold projection", async () => {
    const response = await GET(statusRequest(), params);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    expect(body).toEqual({
      recoveryRequired: true,
      recoveryId: "opaque-operation",
      operationType: "push",
      effectsMayHaveCommitted: true,
    });
    expect(JSON.stringify(body)).not.toMatch(/secret|errorCode|errorMessage|ownerToken/i);

    mocks.inspect.mockResolvedValueOnce(null);
    expect(await (await GET(statusRequest(), params)).json()).toEqual({
      recoveryRequired: false,
    });
  });

  it("requires an explicit, schema-valid review", async () => {
    const response = await POST(request({ ...review, reviewed: false }), params);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("answers 400 to a malformed JSON body without touching the hold", async () => {
    const response = await POST(
      new Request("http://localhost/api/sessions/s1/frame/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: sessionCookie },
        body: '{"recoveryId": "opaque-operation", ',
      }),
      params
    );
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ error: "Invalid recovery review" });
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("rejects a stale hold id without clearing it", async () => {
    mocks.resolve.mockResolvedValueOnce("recovery_changed");
    const response = await POST(request({ ...review, recoveryId: "old-operation" }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "RECOVERY_CHANGED" });
    expect(mocks.resolve).toHaveBeenCalledWith({
      sessionId: "s1",
      ...review,
      recoveryId: "old-operation",
    });
  });

  it.each(["frame_changed", "session_changed"])(
    "requires the exact authoritative snapshot for %s",
    async (result) => {
      mocks.resolve.mockResolvedValueOnce(result);
      const response = await POST(request(review), params);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_CHANGED" });
    }
  );

  describe("an opening-turn review with no frame (frameId null)", () => {
    const opening = { ...review, frameId: null, turn: 0 };

    it("clears the hold when the session has no committed frame", async () => {
      const response = await POST(request(opening), params);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ recoveryRequired: false, resolved: true });
      expect(mocks.resolve).toHaveBeenCalledWith({ sessionId: "s1", ...opening });
    });

    it("answers 409 when the session already has frames", async () => {
      mocks.resolve.mockResolvedValueOnce("frame_changed");
      const response = await POST(request(opening), params);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_CHANGED" });
    });

    it("rejects a frameless review past turn 0 without touching the hold", async () => {
      const response = await POST(request({ ...opening, turn: 3 }), params);
      expect(response.status).toBe(400);
      expect(mocks.resolve).not.toHaveBeenCalled();
    });
  });

  it("returns not found when the session disappeared", async () => {
    mocks.resolve.mockResolvedValueOnce("session_not_found");
    const response = await POST(request(review), params);
    expect(response.status).toBe(404);
  });

  it("clears only the matching hold after frame verification", async () => {
    const response = await POST(request(review), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ recoveryRequired: false, resolved: true });
    expect(mocks.resolve).toHaveBeenCalledWith({ sessionId: "s1", ...review });
  });
});
