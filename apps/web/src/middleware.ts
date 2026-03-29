/**
 * Next.js Middleware — Session Token Validation
 *
 * Validates the mythx-session httpOnly cookie on protected routes.
 * Attaches decoded identity as x-session-* headers for downstream handlers.
 *
 * Public routes (no cookie required):
 *   /api/sessions/create, /api/sessions/join, /api/session-identity,
 *   /api/sessions/[id]/token, /join, /play, /solo/new, /multiplayer/new,
 *   /api/worlds/*, static assets, _next/*
 *
 * Protected API routes → 401 if no valid cookie
 * Protected page routes → redirect to /join
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Read the session cookie
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const identity = token ? await verifySessionToken(token) : null;

  // ── Protected API routes ──────────────────────────────────────────────

  if (pathname === "/api/chat") {
    if (!identity) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    if (!identity.isHost) {
      return NextResponse.json({ error: "Only the host can drive AI chat" }, { status: 403 });
    }
    // Attach identity headers for the route handler
    const response = NextResponse.next();
    response.headers.set("x-session-id", identity.sessionId);
    response.headers.set("x-session-player-id", identity.playerId);
    response.headers.set("x-session-is-host", String(identity.isHost));
    response.headers.set("x-session-role", identity.role);
    if (identity.characterId) {
      response.headers.set("x-session-character-id", identity.characterId);
    }
    return response;
  }

  // ── Protected page routes ─────────────────────────────────────────────

  // /solo/[sessionId] and /lobby/[sessionId] require a valid cookie
  // Exclude /solo/new (public wizard page)
  if (pathname === "/solo/new") {
    return NextResponse.next();
  }

  const soloMatch = pathname.match(/^\/solo\/([^/]+)$/);
  const lobbyMatch = pathname.match(/^\/lobby\/([^/]+)$/);

  if (soloMatch || lobbyMatch) {
    if (!identity) {
      // No cookie — redirect to join page
      const joinUrl = request.nextUrl.clone();
      joinUrl.pathname = "/join";
      return NextResponse.redirect(joinUrl);
    }
    // Let the page render — useSessionIdentity will read from cookie via API
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // API routes that need auth
    "/api/chat",
    // Page routes that need auth (lobby excluded — useSessionIdentity handles it)
    "/solo/:path*",
  ],
};
