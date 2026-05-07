/**
 * Tests for /api/training/rate and /api/training/regenerate.
 *
 * The behavior under test:
 *   1. Valid bodies return 200 + { ok: true } and emit the right BusEvent
 *      on the right channel.
 *   2. Invalid bodies return 400 with a zod error payload.
 *   3. The emitted event uses the canonical type name (PLAYER_RATED /
 *      PLAYER_REGENERATED) so the gameplay-event sink TYPE_MAP matches.
 *
 * The event bus is intercepted via vi.mock; we don't actually route through
 * the WS adapter or the real sink in these tests.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const publish = vi.fn();

vi.mock("@/server/eventBus", () => ({
  getEventBus: () => ({ publish }),
  createEvent: (
    type: string,
    channel: string,
    payload: unknown,
    source: { type: string },
    sessionId: string
  ) => ({
    id: `evt-${Math.random().toString(36).slice(2)}`,
    type,
    channel,
    timestamp: Date.now(),
    source,
    sessionId,
    payload,
  }),
}));

import { POST as ratePOST } from "../rate/route";
import { POST as regeneratePOST } from "../regenerate/route";

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/training/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("/api/training/rate", () => {
  beforeEach(() => {
    publish.mockClear();
  });

  it("emits PLAYER_RATED on the training channel for a valid body", async () => {
    const res = await ratePOST(
      jsonRequest({
        rated_event_id: "msg-abc",
        score: 1,
        sessionId: "sess-123",
      })
    );

    expect(res.status).toBe(200);
    // Response now echoes the resolved `rated_event_id` (since the
    // route also accepts `rated_turn_id` and resolves it server-side).
    // For the explicit-id form, it's just the same id back.
    expect(await res.json()).toEqual({ ok: true, rated_event_id: "msg-abc" });
    expect(publish).toHaveBeenCalledTimes(1);
    const [channel, event] = publish.mock.calls[0];
    expect(channel).toBe("session:sess-123:training");
    expect(event.type).toBe("PLAYER_RATED");
    expect(event.payload).toEqual({ rated_event_id: "msg-abc", score: 1 });
    expect(event.sessionId).toBe("sess-123");
  });

  it("accepts score=-1 and score=0", async () => {
    for (const score of [-1, 0]) {
      publish.mockClear();
      const res = await ratePOST(jsonRequest({ rated_event_id: "x", score, sessionId: "s" }));
      expect(res.status).toBe(200);
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish.mock.calls[0][1].payload.score).toBe(score);
    }
  });

  it("rejects score outside [-1, 0, 1] with 400", async () => {
    const res = await ratePOST(jsonRequest({ rated_event_id: "x", score: 2, sessionId: "s" }));
    expect(res.status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects missing fields with 400", async () => {
    const res = await ratePOST(jsonRequest({ rated_event_id: "x" }));
    expect(res.status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects non-JSON body with 400", async () => {
    const req = new Request("http://localhost/api/training/rate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not json",
    });
    const res = await ratePOST(req);
    expect(res.status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });
});

describe("/api/training/regenerate", () => {
  beforeEach(() => {
    publish.mockClear();
  });

  it("emits PLAYER_REGENERATED on the training channel for a valid body", async () => {
    const res = await regeneratePOST(
      jsonRequest({
        regenerated_turn_id: "turn-xyz",
        sessionId: "sess-123",
      })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(publish).toHaveBeenCalledTimes(1);
    const [channel, event] = publish.mock.calls[0];
    expect(channel).toBe("session:sess-123:training");
    expect(event.type).toBe("PLAYER_REGENERATED");
    expect(event.payload).toEqual({ regenerated_turn_id: "turn-xyz" });
    expect(event.sessionId).toBe("sess-123");
  });

  it("rejects missing regenerated_turn_id with 400", async () => {
    const res = await regeneratePOST(jsonRequest({ sessionId: "s" }));
    expect(res.status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects empty regenerated_turn_id with 400", async () => {
    const res = await regeneratePOST(jsonRequest({ regenerated_turn_id: "", sessionId: "s" }));
    expect(res.status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });
});
