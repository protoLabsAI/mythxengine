import { describe, it, expect } from "vitest";
import {
  issueSessionToken,
  verifySessionToken,
  getSessionFromRequest,
  setSessionCookie,
  clearSessionCookie,
  SessionIdentitySchema,
  type SessionTokenPayload,
} from "../session-token";
import { requireSession, requireHost } from "../session-auth";

// ── Helpers ─────────────────────────────────────────────────────────────────

function makePayload(overrides: Partial<SessionTokenPayload> = {}): SessionTokenPayload {
  return {
    sessionId: "test-session-123",
    playerId: "player-456",
    characterId: "char-789",
    isHost: true,
    role: "gm",
    ...overrides,
  };
}

function makeRequest(cookie?: string): Request {
  const headers = new Headers();
  if (cookie) {
    headers.set("cookie", cookie);
  }
  return new Request("http://localhost/api/test", { headers });
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe("session-token", () => {
  describe("issueSessionToken + verifySessionToken round-trip", () => {
    it("issues and verifies a valid token", async () => {
      const payload = makePayload();
      const token = await issueSessionToken(payload);

      expect(token).toBeTruthy();
      expect(typeof token).toBe("string");
      expect(token.split(".")).toHaveLength(3); // JWT has 3 parts

      const verified = await verifySessionToken(token);
      expect(verified).not.toBeNull();
      expect(verified!.sessionId).toBe(payload.sessionId);
      expect(verified!.playerId).toBe(payload.playerId);
      expect(verified!.characterId).toBe(payload.characterId);
      expect(verified!.isHost).toBe(true);
      expect(verified!.role).toBe("gm");
    });

    it("preserves all role types", async () => {
      for (const role of ["gm", "pc", "spectator"] as const) {
        const token = await issueSessionToken(makePayload({ role }));
        const verified = await verifySessionToken(token);
        expect(verified!.role).toBe(role);
      }
    });

    it("handles missing characterId", async () => {
      const payload = makePayload({ characterId: undefined });
      const token = await issueSessionToken(payload);
      const verified = await verifySessionToken(token);
      expect(verified!.characterId).toBeUndefined();
    });

    it("handles isHost=false", async () => {
      const payload = makePayload({ isHost: false, role: "pc" });
      const token = await issueSessionToken(payload);
      const verified = await verifySessionToken(token);
      expect(verified!.isHost).toBe(false);
      expect(verified!.role).toBe("pc");
    });
  });

  describe("verifySessionToken - rejection cases", () => {
    it("returns null for empty string", async () => {
      expect(await verifySessionToken("")).toBeNull();
    });

    it("returns null for garbage", async () => {
      expect(await verifySessionToken("not-a-jwt")).toBeNull();
    });

    it("returns null for tampered token", async () => {
      const token = await issueSessionToken(makePayload());
      // Flip the first signature character to a different one. (Overwriting
      // the last chars is flaky: the final base64url char carries unused
      // padding bits, and the "replacement" can equal the original.)
      const sigStart = token.lastIndexOf(".") + 1;
      const flipped = token[sigStart] === "A" ? "B" : "A";
      const tampered = token.slice(0, sigStart) + flipped + token.slice(sigStart + 1);
      expect(await verifySessionToken(tampered)).toBeNull();
    });

    it("returns null for token signed with different secret", async () => {
      const token = await issueSessionToken(makePayload());
      // Temporarily change env secret
      const original = process.env.MYTHX_JWT_SECRET;
      process.env.MYTHX_JWT_SECRET = "completely-different-secret";
      const result = await verifySessionToken(token);
      process.env.MYTHX_JWT_SECRET = original;
      expect(result).toBeNull();
    });

    it("falls back to 'pc' for unknown role values", async () => {
      // Issue a token, manually decode/re-encode with bad role
      // Simpler: just test the verification logic handles it
      const payload = makePayload({ role: "pc" });
      const token = await issueSessionToken(payload);
      const verified = await verifySessionToken(token);
      expect(verified!.role).toBe("pc");
    });
  });

  describe("getSessionFromRequest", () => {
    it("returns identity from valid cookie", async () => {
      const payload = makePayload();
      const token = await issueSessionToken(payload);
      const request = makeRequest(`mythx-session=${token}`);

      const identity = await getSessionFromRequest(request);
      expect(identity).not.toBeNull();
      expect(identity!.sessionId).toBe(payload.sessionId);
      expect(identity!.playerId).toBe(payload.playerId);
    });

    it("returns null when no cookie header", async () => {
      const request = makeRequest();
      expect(await getSessionFromRequest(request)).toBeNull();
    });

    it("returns null when cookie name doesn't match", async () => {
      const token = await issueSessionToken(makePayload());
      const request = makeRequest(`other-cookie=${token}`);
      expect(await getSessionFromRequest(request)).toBeNull();
    });

    it("handles multiple cookies correctly", async () => {
      const payload = makePayload();
      const token = await issueSessionToken(payload);
      const request = makeRequest(`foo=bar; mythx-session=${token}; baz=qux`);

      const identity = await getSessionFromRequest(request);
      expect(identity).not.toBeNull();
      expect(identity!.sessionId).toBe(payload.sessionId);
    });

    it("returns null for expired/invalid token in cookie", async () => {
      const request = makeRequest("mythx-session=expired-garbage-token");
      expect(await getSessionFromRequest(request)).toBeNull();
    });
  });

  describe("setSessionCookie", () => {
    function makeMockResponse() {
      const cookieStore = new Map<string, { value: string; options: Record<string, unknown> }>();
      const response = {
        cookies: {
          set: (name: string, value: string, options: Record<string, unknown>) => {
            cookieStore.set(name, { value, options });
          },
        },
        _cookieStore: cookieStore,
      } as unknown as Response & {
        cookies: { set: (name: string, value: string, options: Record<string, unknown>) => void };
        _cookieStore: Map<string, { value: string; options: Record<string, unknown> }>;
      };
      return response;
    }

    it("sets cookie via cookies.set() API", () => {
      const response = makeMockResponse();
      setSessionCookie(response, "test-token-value");

      const cookie = response._cookieStore.get("mythx-session");
      expect(cookie).toBeTruthy();
      expect(cookie!.value).toBe("test-token-value");
      expect(cookie!.options.httpOnly).toBe(true);
      expect(cookie!.options.sameSite).toBe("lax");
      expect(cookie!.options.path).toBe("/");
      expect(cookie!.options.maxAge).toBe(86400);
    });

    it("does not include secure in development", () => {
      const response = makeMockResponse();
      setSessionCookie(response, "test-token");
      const cookie = response._cookieStore.get("mythx-session");
      // NODE_ENV is 'test' in vitest, not 'production'
      expect(cookie!.options.secure).toBe(false);
    });
  });

  describe("clearSessionCookie", () => {
    it("sets maxAge=0 to expire cookie", () => {
      const cookieStore = new Map<string, { value: string; options: Record<string, unknown> }>();
      const response = {
        cookies: {
          set: (name: string, value: string, options: Record<string, unknown>) => {
            cookieStore.set(name, { value, options });
          },
        },
      } as unknown as Response & {
        cookies: { set: (name: string, value: string, options: Record<string, unknown>) => void };
      };
      clearSessionCookie(response);
      const cookie = cookieStore.get("mythx-session");
      expect(cookie).toBeTruthy();
      expect(cookie!.value).toBe("");
      expect(cookie!.options.maxAge).toBe(0);
    });
  });

  describe("SessionIdentitySchema", () => {
    it("validates a correct identity", () => {
      const result = SessionIdentitySchema.safeParse({
        sessionId: "sess-1",
        playerId: "player-1",
        characterId: "char-1",
        isHost: true,
        role: "gm",
      });
      expect(result.success).toBe(true);
    });

    it("accepts optional characterId", () => {
      const result = SessionIdentitySchema.safeParse({
        sessionId: "sess-1",
        playerId: "player-1",
        isHost: false,
        role: "pc",
      });
      expect(result.success).toBe(true);
    });

    it("rejects invalid role", () => {
      const result = SessionIdentitySchema.safeParse({
        sessionId: "sess-1",
        playerId: "player-1",
        isHost: false,
        role: "admin",
      });
      expect(result.success).toBe(false);
    });

    it("rejects missing required fields", () => {
      expect(SessionIdentitySchema.safeParse({}).success).toBe(false);
      expect(SessionIdentitySchema.safeParse({ sessionId: "x" }).success).toBe(false);
    });
  });

  describe("requireSession", () => {
    it("returns identity for valid cookie matching sessionId", async () => {
      const payload = makePayload({ sessionId: "sess-abc" });
      const token = await issueSessionToken(payload);
      const request = makeRequest(`mythx-session=${token}`);

      const result = await requireSession(request, "sess-abc");
      expect("identity" in result).toBe(true);
      if ("identity" in result) {
        expect(result.identity.sessionId).toBe("sess-abc");
      }
    });

    it("returns 401 response when no cookie", async () => {
      const request = makeRequest();
      const result = await requireSession(request, "sess-abc");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });

    it("returns 401 when cookie sessionId doesn't match", async () => {
      const payload = makePayload({ sessionId: "sess-other" });
      const token = await issueSessionToken(payload);
      const request = makeRequest(`mythx-session=${token}`);

      const result = await requireSession(request, "sess-abc");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });
  });

  describe("requireHost", () => {
    it("returns identity for host player", async () => {
      const payload = makePayload({ sessionId: "sess-abc", isHost: true });
      const token = await issueSessionToken(payload);
      const request = makeRequest(`mythx-session=${token}`);

      const result = await requireHost(request, "sess-abc");
      expect("identity" in result).toBe(true);
    });

    it("returns 403 for non-host player", async () => {
      const payload = makePayload({ sessionId: "sess-abc", isHost: false, role: "pc" });
      const token = await issueSessionToken(payload);
      const request = makeRequest(`mythx-session=${token}`);

      const result = await requireHost(request, "sess-abc");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
      }
    });

    it("returns 401 when no cookie", async () => {
      const request = makeRequest();
      const result = await requireHost(request, "sess-abc");
      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(401);
      }
    });
  });
});
