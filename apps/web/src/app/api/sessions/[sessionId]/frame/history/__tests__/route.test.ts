/**
 * GET /frame/history — every response is non-cacheable, and an unexpected
 * failure is logged with the sessionId and returned as a JSON 500 (#990).
 * The frames/beats projection itself is covered end to end in
 * ../../__tests__/reload.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  createSqliteToolContext: () => ({ sessions: { get: mocks.getSession } }),
}));
vi.mock("@/lib/session-auth", () => ({ requireSession: mocks.requireSession }));

import { GET } from "../route";

const NO_STORE = "no-store, max-age=0";
const params = () => ({ params: Promise.resolve({ sessionId: "s1" }) });
const request = () => new Request("http://localhost/api/sessions/s1/frame/history");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({ identity: { sessionId: "s1", isHost: true } });
  mocks.getSession.mockResolvedValue({ id: "s1", worldState: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /frame/history caching and errors", () => {
  it("sends no-store on the 200", async () => {
    const response = await GET(request(), params());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ frames: [], beats: {} });
  });

  it("sends no-store on the 404 for an unknown session", async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    const response = await GET(request(), params());
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Session not found" });
  });

  it("sends no-store on the 401 without reading the session", async () => {
    mocks.requireSession.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Not authenticated" }, { status: 401 }),
    });
    const response = await GET(request(), params());
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("logs a failed session read with the sessionId and returns a no-store JSON 500", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getSession.mockRejectedValueOnce(new Error("database is locked"));

    const response = await GET(request(), params());

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    expect(await response.json()).toEqual({ error: "Failed to read frame history" });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("[/frame/history]"),
      expect.objectContaining({ sessionId: "s1", error: "database is locked" })
    );
  });
});
