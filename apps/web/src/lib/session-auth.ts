/**
 * Session Auth Guards
 *
 * DRY helpers for API routes that need cookie-based identity validation.
 * Separated from session-token.ts because NextResponse import breaks
 * server.ts which runs via tsx outside the Next.js runtime.
 */

import { NextResponse } from "next/server";
import { getSessionFromRequest, type SessionTokenPayload } from "./session-token";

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
