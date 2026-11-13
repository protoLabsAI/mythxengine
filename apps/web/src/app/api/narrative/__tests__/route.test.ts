/**
 * Request-body validation + the record-keyed `currentState` fields for
 * POST /api/narrative.
 *
 * Covers the zod-4 migration change (#876 F6): `currentState.characters`
 * and `currentState.worldState` moved from one-argument `z.record(V)` to
 * `z.record(z.string(), V)` — the string-keyed record on both zod 3.25
 * and zod 4. The model layer is mocked so a valid body streams a 200
 * without a real LLM call; the point under test is the Zod boundary.
 */

import { describe, it, expect, vi } from "vitest";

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

async function narrate(body: unknown): Promise<Response> {
  const { POST } = await import("../route");
  return POST(
    new Request("http://t/api/narrative", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("POST /api/narrative — body validation", () => {
  it("400 with the issues list when recentActions is missing", async () => {
    const res = await narrate({});
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid request");
    expect(Array.isArray(json.details)).toBe(true);
    expect(json.details.length).toBeGreaterThan(0);
  });

  it("400 when currentState.characters is not a record object", async () => {
    const res = await narrate({
      recentActions: [{ toolName: "roll_dice", result: { total: 7 } }],
      currentState: { characters: "not-a-record" },
    });
    expect(res.status).toBe(400);
  });

  it("accepts record-keyed characters/worldState and streams a 200", async () => {
    const res = await narrate({
      recentActions: [{ toolName: "roll_dice", result: { total: 7 } }],
      currentState: {
        characters: {
          rook: { name: "Rook", archetype: "scoundrel" },
          stranger: {},
        },
        worldState: { tension: "high", flags: { alarm: true } },
      },
    });
    expect(res.status).toBe(200);
  });
});
