/**
 * Tests for the POST /api/push/send authentication gate.
 *
 * Focused on the X-API-Key check, which is now a constant-time
 * sha256 + timingSafeEqual comparison rather than a short-circuiting
 * `!==`. A correct key must clear the gate; any wrong key, a missing
 * header, or an unconfigured PUSH_API_KEY must all return 401 with the
 * generic `{ error: "Unauthorized" }` body.
 *
 * The success case asserts the request clears auth (reaches the body
 * parser) without needing the VAPID / storage / web-push machinery:
 * a correct key with a malformed JSON body returns 400, not 401.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const SECRET_KEY = "s3cr3t-push-key-correct-length-value";

beforeEach(() => {
  vi.stubEnv("PUSH_API_KEY", SECRET_KEY);
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function postSend(
  apiKey: string | null,
  body: string = JSON.stringify({ userId: "u1", title: "t", body: "b" })
): Promise<Response> {
  const { POST } = await import("../route.js");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey !== null) headers["x-api-key"] = apiKey;
  const req = new Request("http://localhost/api/push/send", {
    method: "POST",
    headers,
    body,
  });
  return POST(req);
}

describe("POST /api/push/send — API key authentication", () => {
  it("accepts the correct key (clears the auth gate)", async () => {
    // A correct key + malformed JSON reaches the body parser (400),
    // which can only happen after the 401 gate has passed. This proves
    // the key was accepted without exercising VAPID / storage / web-push.
    const res = await postSend(SECRET_KEY, "not json");
    expect(res.status).toBe(400);
    expect(res.status).not.toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Invalid JSON body");
  });

  it("rejects a wrong key of the same length (401)", async () => {
    const sameLength = "x".repeat(SECRET_KEY.length);
    expect(sameLength.length).toBe(SECRET_KEY.length);
    const res = await postSend(sameLength);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("rejects a wrong key of a different length (401, never throws)", async () => {
    // Hashing both sides to a fixed-length digest means timingSafeEqual
    // gets equal-length buffers even here, so it returns false instead
    // of throwing on a length mismatch.
    const res = await postSend("short");
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("rejects a missing x-api-key header (401)", async () => {
    const res = await postSend(null);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("rejects every request when PUSH_API_KEY is unset (401)", async () => {
    vi.stubEnv("PUSH_API_KEY", "");
    const res = await postSend(SECRET_KEY);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });
});
