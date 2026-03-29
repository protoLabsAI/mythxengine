/**
 * Server-Issued Session Tokens
 *
 * Uses signed JWTs stored in httpOnly cookies to identify players.
 * Replaces the per-tab sessionStorage approach which couldn't survive
 * new tabs, device switches, or direct URL visits.
 */

import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { NextResponse } from "next/server";

// ── Token Payload ───────────────────────────────────────────────────────────

/** Matches PlayerRole from @rpg-mcp/types: "gm" | "pc" | "spectator" */
export type SessionRole = "gm" | "pc" | "spectator";

export const SessionIdentitySchema = z.object({
  sessionId: z.string(),
  playerId: z.string(),
  characterId: z.string().optional(),
  isHost: z.boolean(),
  role: z.enum(["gm", "pc", "spectator"]),
});

export interface SessionTokenPayload {
  sessionId: string;
  playerId: string;
  characterId?: string;
  isHost: boolean;
  role: SessionRole;
}

// ── Secret ──────────────────────────────────────────────────────────────────

const DEV_SECRET = "mythx-dev-secret-do-not-use-in-prod";

function getSecret(): Uint8Array {
  const secret = process.env.MYTHX_JWT_SECRET || DEV_SECRET;
  return new TextEncoder().encode(secret);
}

// ── Token Operations ────────────────────────────────────────────────────────

/**
 * Issue a signed JWT for a player's session identity.
 */
export async function issueSessionToken(payload: SessionTokenPayload): Promise<string> {
  const jwt = new SignJWT({
    sid: payload.sessionId,
    pid: payload.playerId,
    cid: payload.characterId ?? "",
    host: payload.isHost ? 1 : 0,
    role: payload.role,
  });
  return jwt
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getSecret());
}

/**
 * Verify and decode a session token.
 * Returns null on any failure (expired, tampered, malformed).
 */
export async function verifySessionToken(token: string): Promise<SessionTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    const sid = payload.sid as string | undefined;
    const pid = payload.pid as string | undefined;
    if (!sid || !pid) return null;

    const role = payload.role as string;
    const validRole: SessionRole =
      role === "gm" || role === "pc" || role === "spectator" ? role : "pc";

    return {
      sessionId: sid,
      playerId: pid,
      characterId: (payload.cid as string) || undefined,
      isHost: Boolean(payload.host),
      role: validRole,
    };
  } catch {
    return null;
  }
}

// ── Cookie Helpers ──────────────────────────────────────────────────────────

const COOKIE_NAME = "mythx-session";
const MAX_AGE = 86400; // 24 hours

/**
 * Set the session cookie on a NextResponse.
 * Call this after issuing a token.
 */
export function setSessionCookie(response: Response, token: string): Response {
  const isProduction = process.env.NODE_ENV === "production";
  const cookie = [
    `${COOKIE_NAME}=${token}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    `Max-Age=${MAX_AGE}`,
    ...(isProduction ? ["Secure"] : []),
  ].join("; ");

  response.headers.append("Set-Cookie", cookie);
  return response;
}

/**
 * Clear the session cookie.
 */
export function clearSessionCookie(response: Response): Response {
  response.headers.append(
    "Set-Cookie",
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
  return response;
}

/**
 * Read and verify the session token from a Request's cookies.
 * Returns null if no cookie or verification fails.
 */
export async function getSessionFromRequest(request: Request): Promise<SessionTokenPayload | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;

  const token = parseCookieValue(cookieHeader, COOKIE_NAME);
  if (!token) return null;

  return verifySessionToken(token);
}

/**
 * Extract a cookie value from a cookie header string.
 */
function parseCookieValue(cookieHeader: string, name: string): string | null {
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : null;
}

/** The cookie name, exported for use in middleware */
export const SESSION_COOKIE_NAME = COOKIE_NAME;

// ── Auth Guards (DRY helpers for API routes) ────────────────────────────────

interface AuthResult {
  identity: SessionTokenPayload;
}

interface AuthError {
  response: NextResponse;
}

/**
 * Validate session identity from request cookie.
 * Returns the identity or a pre-built error response.
 *
 * Usage:
 *   const auth = await requireSession(request, sessionId);
 *   if ("response" in auth) return auth.response;
 *   const { identity } = auth;
 */
export async function requireSession(
  request: Request,
  sessionId: string
): Promise<AuthResult | AuthError> {
  const identity = await getSessionFromRequest(request);
  if (!identity || identity.sessionId !== sessionId) {
    return {
      response: NextResponse.json({ error: "Not authenticated" }, { status: 401 }),
    };
  }
  return { identity };
}

/**
 * Validate session identity AND require host role.
 */
export async function requireHost(
  request: Request,
  sessionId: string
): Promise<AuthResult | AuthError> {
  const result = await requireSession(request, sessionId);
  if ("response" in result) return result;
  if (!result.identity.isHost) {
    return {
      response: NextResponse.json(
        { error: "Only the host can perform this action" },
        { status: 403 }
      ),
    };
  }
  return result;
}
