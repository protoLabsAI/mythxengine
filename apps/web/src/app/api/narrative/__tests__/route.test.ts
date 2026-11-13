/**
 * Auth + request-body validation for POST /api/narrative.
 *
 * Auth: the route triggers a paid LLM call, so it rejects any request
 * without a valid signed session cookie (401) before parsing the body
 * or touching the model — the same posture as the session action and
 * push/send routes.
 *
 * Validation covers the zod-4 migration change (#876 F6): the record-keyed
 * `currentState.characters` and `currentState.worldState` fields moved from
 * one-argument `z.record(V)` to `z.record(z.string(), V)` — the string-keyed
 * record on both zod 3.25 and zod 4. The model layer is mocked so a valid,
 * authenticated body streams a 200 without a real LLM call; the point under
 * test is the auth guard and the Zod boundary, not the generation.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

vi.mock("ai", () => ({
  streamText: vi.fn(() => ({
    toTextStreamResponse: () => new Response("narration", { status: 200 }),
  })),
}));

vi.mock("@/lib/ai-provider", () => ({
  getModel: vi.fn(() => ({ id: "mock-model" })),
}));

vi.mock("@/lib/langfuse", () => ({
  getTelemetryConfig: vi.fn(() => ({})),
}));

vi.mock("../prompt", () => ({
  buildNarrativeSystemPrompt: vi.fn(async () => "system prompt"),
}));

beforeEach(() => {
  vi.stubEnv("MYTHX_JWT_SECRET", "test-narrative-secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** A valid signed session cookie header for an authenticated caller. */
async function sessionCookie(): Promise<string> {
  const token = await issueSessionToken({
    sessionId: "sess-1",
    playerId: "p1",
    isHost: true,
    role: "gm",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

async function narrate(body: unknown, cookie?: string): Promise<Response> {
  const { POST } = await import("../route");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return POST(
    new Request("http://t/api/narrative", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
  );
}

describe("POST /api/narrative — auth", () => {
  it("401 without a session cookie, before any LLM work", async () => {
    const res = await narrate({
      recentActions: [{ toolName: "roll_dice", result: { total: 7 } }],
    });
    expect(res.status).toBe(401);
    const { streamText } = await import("ai");
    expect(vi.mocked(streamText)).not.toHaveBeenCalled();
  });

  it("401 when the session cookie is malformed/tampered", async () => {
    const res = await narrate(
      { recentActions: [{ toolName: "roll_dice", result: { total: 7 } }] },
      `${SESSION_COOKIE_NAME}=not-a-real-token`
    );
    expect(res.status).toBe(401);
  });
});

describe("POST /api/narrative — body validation", () => {
  it("400 with the issues list when recentActions is missing", async () => {
    const res = await narrate({}, await sessionCookie());
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid request");
    expect(Array.isArray(json.details)).toBe(true);
    expect(json.details.length).toBeGreaterThan(0);
  });

  it("400 when currentState.characters is not a record object", async () => {
    const res = await narrate(
      {
        recentActions: [{ toolName: "roll_dice", result: { total: 7 } }],
        currentState: { characters: "not-a-record" },
      },
      await sessionCookie()
    );
    expect(res.status).toBe(400);
  });

  it("accepts record-keyed characters/worldState and streams a 200", async () => {
    const res = await narrate(
      {
        recentActions: [{ toolName: "roll_dice", result: { total: 7 } }],
        currentState: {
          characters: {
            rook: { name: "Rook", archetype: "scoundrel" },
            stranger: {},
          },
          worldState: { tension: "high", flags: { alarm: true } },
        },
      },
      await sessionCookie()
    );
    expect(res.status).toBe(200);
  });
});
