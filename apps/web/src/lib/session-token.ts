/**
 * Server-Issued Session Tokens
 *
 * Uses signed JWTs stored in httpOnly cookies to identify players.
 * Replaces the per-tab sessionStorage approach which couldn't survive
 * new tabs, device switches, or direct URL visits.
 */

import { SignJWT, jwtVerify, type JWTPayload } from "jose";

// ── Token Payload ───────────────────────────────────────────────────────────

export interface SessionTokenPayload {
  sessionId: string;
  playerId: string;
  characterId?: string;
  isHost: boolean;
  role: "gm" | "player";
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
  return new SignJWT({
    sid: payload.sessionId,
    pid: payload.playerId,
    cid: payload.characterId,
    host: payload.isHost,
    role: payload.role,
  } as unknown as JWTPayload)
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

    return {
      sessionId: sid,
      playerId: pid,
      characterId: (payload.cid as string) || undefined,
      isHost: Boolean(payload.host),
      role: (payload.role as "gm" | "player") || "player",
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
