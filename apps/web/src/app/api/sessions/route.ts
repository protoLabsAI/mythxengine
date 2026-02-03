import { NextResponse } from "next/server";
import { getPayload, type Where } from "payload";
import { z } from "zod";
import config from "@/payload.config";
import { formatRelativeTime } from "@/lib/date-utils";

/**
 * Query parameter validation schema
 */
const QuerySchema = z.object({
  status: z.enum(["active", "paused", "completed"]).optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
});

/**
 * POST request body validation schema
 */
const CreateSessionSchema = z.object({
  sessionId: z.string().uuid(),
  name: z.string().min(1).max(100),
  worldPackId: z.string().min(1),
});

/**
 * GET /api/sessions
 * List all sessions, optionally filtered by status
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);

    // Validate query parameters
    const queryResult = QuerySchema.safeParse({
      status: url.searchParams.get("status") ?? undefined,
      limit: url.searchParams.get("limit") ?? 50,
    });

    if (!queryResult.success) {
      return NextResponse.json(
        { error: "Invalid query parameters", details: queryResult.error.issues },
        { status: 400 }
      );
    }

    const { status, limit } = queryResult.data;
    const payload = await getPayload({ config });

    const where: Where = status ? { status: { equals: status } } : {};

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
 * POST /api/sessions
 * Create a new session
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Validate request body
    const parseResult = CreateSessionSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { sessionId, name, worldPackId } = parseResult.data;
    const payload = await getPayload({ config });

    // Check if session already exists
    const existing = await payload.find({
      collection: "sessions",
      where: { sessionId: { equals: sessionId } },
      limit: 1,
    });

    if (existing.docs.length > 0) {
      return NextResponse.json(
        { error: "Session already exists" },
        { status: 409 }
      );
    }

    // Create the session
    const session = await payload.create({
      collection: "sessions",
      data: {
        sessionId,
        name,
        worldPackId,
        status: "active",
        seq: 1,
        state: {
          worldPackId,
          characters: {},
          enemies: {},
          players: {},
          combat: null,
          gameTime: { day: 1, hour: 6, minute: 0 },
        },
        gameTime: { day: 1, hour: 6, minute: 0 },
      },
    });

    return NextResponse.json({
      sessionId: session.sessionId,
      name: session.name,
      worldPackId: session.worldPackId,
    });
  } catch (err) {
    console.error("[/api/sessions POST] Error:", err);
    return NextResponse.json(
      { error: "Failed to create session" },
      { status: 500 }
    );
  }
}
