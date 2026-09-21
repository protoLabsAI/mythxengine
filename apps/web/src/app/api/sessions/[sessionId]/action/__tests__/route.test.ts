/**
 * The session action endpoint answers to somebody (#837).
 *
 * It used to take any action, for any player id, from anyone who could
 * reach it: no cookie, no membership check. The UI had always refused to
 * submit as anyone but the current player, so the rule existed — just
 * nowhere that mattered.
 *
 * These tests issue real session tokens rather than mocking the guard, so
 * a change that loosens `requireSession` or the identity check fails here
 * instead of passing against a stub.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionState } from "@mythxengine/types";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  handler: vi.fn(),
  publish: vi.fn(),
}));

vi.mock("@/lib/sqlite-tool-context", () => ({
  createSqliteToolContext: () => ({}),
  getSessionManager: () => ({ get: mocks.get }),
}));
vi.mock("@/server/eventBus", () => ({
  getEventBus: () => ({ publish: mocks.publish }),
  Channels: { interrupt: (id: string) => `interrupt:${id}` },
  createEvent: (type: string) => ({ type }),
}));
vi.mock("@mythxengine/tools", () => ({
  allSharedTools: [
    {
      name: "submit_player_action",
      inputSchema: { safeParse: (v: unknown) => ({ success: true, data: v }) },
      handler: mocks.handler,
    },
  ],
  // The route runs the handler through this boundary (#828); these tests
  // are about who may call the route, so it just runs what it is given
  runToolHandler: <T>(run: () => Promise<T>) => run(),
}));

import { POST } from "../route";
import { issueSessionToken, type SessionTokenPayload } from "@/lib/session-token";

const params = { params: Promise.resolve({ sessionId: "s1" }) };

async function cookieFor(overrides: Partial<SessionTokenPayload> = {}): Promise<string> {
  const token = await issueSessionToken({
    sessionId: "s1",
    playerId: "player-1",
    isHost: false,
    role: "player",
    ...overrides,
  } as SessionTokenPayload);
  return `mythx-session=${token}`;
}

function submit(body: unknown, cookie?: string): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  return new Request("http://localhost/api/sessions/s1/action", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const action = { playerId: "player-1", action: "kick the door", target: "door" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.handler.mockResolvedValue({ ok: true });
  mocks.get.mockResolvedValue({
    players: { "player-1": { id: "player-1" }, "player-2": { id: "player-2" } },
  } as unknown as SessionState);
});

describe("who may submit a player action", () => {
  it("refuses an unauthenticated caller", async () => {
    const response = await POST(submit(action), params);

    expect(response.status).toBe(401);
    // The point of the fix: the tool never ran
    expect(mocks.handler).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("refuses a cookie issued for another session", async () => {
    const response = await POST(submit(action, await cookieFor({ sessionId: "other" })), params);

    expect(response.status).toBe(401);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("lets a player submit as themselves", async () => {
    const response = await POST(submit(action, await cookieFor()), params);

    expect(response.status).toBe(200);
    expect(mocks.handler).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "s1", playerId: "player-1" }),
      expect.anything()
    );
    // Target is folded into the action string, as before
    expect(mocks.handler.mock.calls[0][0].action).toBe("kick the door: door");
  });

  it("refuses a player submitting as somebody else", async () => {
    const response = await POST(
      submit({ ...action, playerId: "player-2" }, await cookieFor()),
      params
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("your own") });
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("lets the host answer for a player in the session", async () => {
    const host = await cookieFor({ playerId: "gm", isHost: true, role: "gm" });
    const response = await POST(submit({ ...action, playerId: "player-2" }, host), params);

    expect(response.status).toBe(200);
    expect(mocks.handler).toHaveBeenCalledWith(
      expect.objectContaining({ playerId: "player-2" }),
      expect.anything()
    );
  });

  it("refuses even the host an id that isn't in the session", async () => {
    // The membership half: a host exemption that skipped this would let
    // any id through, which is the same hole wearing a hat
    const host = await cookieFor({ playerId: "gm", isHost: true, role: "gm" });
    const response = await POST(submit({ ...action, playerId: "nobody" }, host), params);

    expect(response.status).toBe(403);
    expect(mocks.handler).not.toHaveBeenCalled();
  });
});
