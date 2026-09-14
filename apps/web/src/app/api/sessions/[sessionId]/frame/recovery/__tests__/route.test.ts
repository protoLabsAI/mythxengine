import { beforeEach, describe, expect, it, vi } from "vitest";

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
const request = (body: unknown) =>
  new Request("http://localhost/api/sessions/s1/frame/recovery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const review = {
  recoveryId: "opaque-operation",
  frameId: "frame-4",
  turn: 4,
  reviewToken: "opaque-reviewed-snapshot",
  reviewed: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.inspect.mockResolvedValue(hold);
  mocks.resolve.mockResolvedValue("resolved");
});

describe("frame session recovery", () => {
  it("returns only the safe, non-cacheable hold projection", async () => {
    const response = await GET(new Request("http://localhost/status"), params);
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
    expect(await (await GET(new Request("http://localhost/status"), params)).json()).toEqual({
      recoveryRequired: false,
    });
  });

  it("requires an explicit, schema-valid review", async () => {
    const response = await POST(request({ ...review, reviewed: false }), params);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toContain("no-store");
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
