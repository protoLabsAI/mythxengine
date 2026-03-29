import { describe, it, expect } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

/**
 * Middleware integration tests.
 *
 * These test the auth boundary by constructing requests with/without
 * valid cookies and verifying the middleware response behavior.
 *
 * Note: We test the middleware logic via the exported functions from
 * session-token.ts since Next.js middleware can't be directly imported
 * in vitest. The requireSession/requireHost guards are the same logic.
 */

import { requireSession, requireHost } from "@/lib/session-token";

function makeRequest(options: { cookie?: string; sessionId?: string } = {}): Request {
  const headers = new Headers();
  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }
  return new Request("http://localhost/api/test", { headers });
}

describe("Auth guards (middleware logic)", () => {
  describe("requireSession", () => {
    it("allows request with valid cookie matching sessionId", async () => {
      const token = await issueSessionToken({
        sessionId: "sess-1",
        playerId: "p-1",
        isHost: true,
        role: "gm",
      });
      const request = makeRequest({ cookie: `${SESSION_COOKIE_NAME}=${token}` });
      const result = await requireSession(request, "sess-1");

      expect("identity" in result).toBe(true);
      if ("identity" in result) {
        expect(result.identity.sessionId).toBe("sess-1");
        expect(result.identity.playerId).toBe("p-1");
      }
    });

    it("rejects request with no cookie (401)", async () => {
      const result = await requireSession(makeRequest(), "sess-1");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });

    it("rejects request with cookie for wrong session (401)", async () => {
      const token = await issueSessionToken({
        sessionId: "sess-other",
        playerId: "p-1",
        isHost: true,
        role: "gm",
      });
      const result = await requireSession(
        makeRequest({ cookie: `${SESSION_COOKIE_NAME}=${token}` }),
        "sess-1"
      );
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });

    it("rejects request with invalid token (401)", async () => {
      const result = await requireSession(
        makeRequest({ cookie: `${SESSION_COOKIE_NAME}=garbage` }),
        "sess-1"
      );
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });
  });

  describe("requireHost", () => {
    it("allows host request", async () => {
      const token = await issueSessionToken({
        sessionId: "sess-1",
        playerId: "p-host",
        isHost: true,
        role: "gm",
      });
      const result = await requireHost(
        makeRequest({ cookie: `${SESSION_COOKIE_NAME}=${token}` }),
        "sess-1"
      );
      expect("identity" in result).toBe(true);
    });

    it("rejects non-host request (403)", async () => {
      const token = await issueSessionToken({
        sessionId: "sess-1",
        playerId: "p-joiner",
        isHost: false,
        role: "pc",
      });
      const result = await requireHost(
        makeRequest({ cookie: `${SESSION_COOKIE_NAME}=${token}` }),
        "sess-1"
      );
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
      }
    });

    it("rejects no cookie (401) before checking host", async () => {
      const result = await requireHost(makeRequest(), "sess-1");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });
  });

  describe("Chat route protection scenarios", () => {
    it("host can access chat", async () => {
      const token = await issueSessionToken({
        sessionId: "game-123",
        playerId: "host-player",
        characterId: "char-1",
        isHost: true,
        role: "gm",
      });
      const result = await requireHost(
        makeRequest({ cookie: `${SESSION_COOKIE_NAME}=${token}` }),
        "game-123"
      );
      expect("identity" in result).toBe(true);
      if ("identity" in result) {
        expect(result.identity.characterId).toBe("char-1");
      }
    });

    it("joiner cannot access chat", async () => {
      const token = await issueSessionToken({
        sessionId: "game-123",
        playerId: "joiner-player",
        isHost: false,
        role: "pc",
      });
      const result = await requireHost(
        makeRequest({ cookie: `${SESSION_COOKIE_NAME}=${token}` }),
        "game-123"
      );
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
        const body = await result.response.json();
        expect(body.error).toContain("host");
      }
    });

    it("anonymous user cannot access chat", async () => {
      const result = await requireHost(makeRequest(), "game-123");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });
  });
});
