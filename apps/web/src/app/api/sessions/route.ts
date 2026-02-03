import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";

/**
 * GET /api/sessions
 * List all sessions, optionally filtered by status
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status"); // active, paused, completed
    const limit = parseInt(url.searchParams.get("limit") ?? "50", 10);

    const payload = await getPayload({ config });

    const where: Record<string, unknown> = {};
    if (status) {
      where.status = { equals: status };
    }

    const result = await payload.find({
      collection: "sessions",
      where,
      limit,
      sort: "-updatedAt",
    });

    // Transform to API response format
    const sessions = result.docs.map((doc) => {
      const state = (doc.state ?? {}) as Record<string, unknown>;
      const players = (state.players ?? {}) as Record<string, unknown>;
      const playerCount = Object.keys(players).length;

      return {
        id: doc.sessionId,
        name: doc.name ?? `Session ${(doc.sessionId as string)?.slice(0, 8) ?? "unknown"}`,
        worldName: doc.worldPackId ?? "Unknown World",
        worldPackId: doc.worldPackId,
        playerCount,
        maxPlayers: 5, // Default max players
        status: doc.status ?? "active",
        lastActivity: formatRelativeTime(doc.updatedAt as string),
        joinable: doc.status === "active" && playerCount < 5,
        joinCode: undefined, // TODO: Implement join codes
      };
    });

    return NextResponse.json({
      sessions,
      total: result.totalDocs,
    });
  } catch (err) {
    console.error("[/api/sessions] Error:", err);
    return NextResponse.json(
      { error: "Failed to fetch sessions", sessions: [] },
      { status: 500 }
    );
  }
}

/**
 * Format a date string as relative time (e.g., "2 min ago", "Yesterday")
 */
function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString();
}
