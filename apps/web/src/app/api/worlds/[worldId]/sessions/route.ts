import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";

interface SessionSummary {
  id: string;
  name: string;
  createdAt?: string;
  lastPlayed?: string;
}

interface WorldInfo {
  id: string;
  name: string;
  description?: string;
  exists: boolean;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ worldId: string }> }
) {
  const { worldId } = await params;

  try {
    const payload = await getPayload({ config });

    // Load world info from Payload CMS
    let world: WorldInfo = {
      id: worldId,
      name: worldId,
      exists: false,
    };

    try {
      const worldResult = await payload.find({
        collection: "worlds",
        where: { packId: { equals: worldId } },
        limit: 1,
      });

      if (worldResult.docs.length > 0) {
        const doc = worldResult.docs[0];
        // Check if compiled data exists (generation completed)
        const hasCompiledData = doc.compiled && typeof doc.compiled === "object";

        if (hasCompiledData) {
          const compiled = doc.compiled as { meta?: { name?: string; tagline?: string } };
          world = {
            id: worldId,
            name: compiled.meta?.name ?? doc.name ?? worldId,
            description: compiled.meta?.tagline ?? doc.tagline,
            exists: true,
          };
        } else {
          // World doc exists but not fully generated
          world = {
            id: worldId,
            name: doc.name ?? worldId,
            description: doc.tagline ?? undefined,
            exists: false,
          };
          console.log(`[/api/worlds/${worldId}/sessions] World exists but compiled data missing`);
        }
      } else {
        console.log(`[/api/worlds/${worldId}/sessions] World not found in Payload`);
      }
    } catch (err) {
      console.error(`[/api/worlds/${worldId}/sessions] Error fetching world:`, err);
    }

    // Fetch sessions for this world from Payload
    const sessions: SessionSummary[] = [];

    try {
      const sessionResult = await payload.find({
        collection: "sessions",
        where: { worldPackId: { equals: worldId } },
        limit: 100,
        sort: "-updatedAt",
      });

      for (const session of sessionResult.docs) {
        sessions.push({
          id: session.sessionId ?? session.id,
          name: session.name ?? `Session ${(session.sessionId ?? session.id).slice(0, 8)}`,
          createdAt: session.createdAt ?? undefined,
          lastPlayed: session.updatedAt ?? session.createdAt ?? undefined,
        });
      }
    } catch (err) {
      console.error(`[/api/worlds/${worldId}/sessions] Error fetching sessions:`, err);
    }

    return NextResponse.json({ world, sessions });
  } catch (error) {
    console.error("Failed to list sessions:", error);
    return NextResponse.json(
      { world: { id: worldId, name: worldId, exists: false }, sessions: [], error: "Failed to list sessions" },
      { status: 500 }
    );
  }
}
