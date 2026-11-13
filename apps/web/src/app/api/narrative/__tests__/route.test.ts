/**
 * Tests for the POST /api/narrative error surface.
 *
 * The catch block must never leak the thrown error message to the
 * client (it can carry internal paths, secrets, or provider internals).
 * A generic error carries a 500 with `{ error: "Internal server error",
 * errorId }`; a credential-resolution error carries a 503 with a fixed
 * `{ error: "AI provider credentials are not configured", errorId }`.
 * The `errorId` ties the response to the server-side log.
 *
 * We drive the failure through `getModel`, the model layer the route
 * invokes inside its try block.
 */

import { describe, it, expect, afterEach, vi } from "vitest";

const VALID_BODY = {
  recentActions: [{ toolName: "roll_test", result: { ok: true } }],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

async function postNarrative(body: unknown = VALID_BODY): Promise<Response> {
  const { POST } = await import("../route.js");
  const req = new Request("http://localhost/api/narrative", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return POST(req);
}

describe("POST /api/narrative — error surface", () => {
  it("returns a generic 500 with an errorId and never the raw message", async () => {
    const SECRET_MESSAGE = "internal detail /secret/path";
    vi.resetModules();
    vi.doMock("@/lib/ai-provider", () => ({
      getModel: () => {
        throw new Error(SECRET_MESSAGE);
      },
    }));

    const res = await postNarrative();
    expect(res.status).toBe(500);

    const text = await res.text();
    expect(text).not.toContain("internal detail");
    expect(text).not.toContain("/secret/path");

    const json = JSON.parse(text);
    expect(json.error).toBe("Internal server error");
    expect(typeof json.errorId).toBe("string");
    expect(json.errorId.length).toBeGreaterThan(0);
  });

  it("returns a 503 with a fixed body (no raw message) for a credential error", async () => {
    const CRED_MESSAGE = "[ai-provider] No credentials for secret-model-xyz";
    vi.resetModules();
    vi.doMock("@/lib/ai-provider", () => ({
      getModel: () => {
        throw new Error(CRED_MESSAGE);
      },
    }));

    const res = await postNarrative();
    expect(res.status).toBe(503);

    const text = await res.text();
    expect(text).not.toContain("[ai-provider] No");
    expect(text).not.toContain("secret-model-xyz");

    const json = JSON.parse(text);
    expect(json.error).toBe("AI provider credentials are not configured");
    expect(typeof json.errorId).toBe("string");
    expect(json.errorId.length).toBeGreaterThan(0);
  });
});
