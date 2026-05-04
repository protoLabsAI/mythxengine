/**
 * /api/generate/start - Create a world_packs row and return packId
 *
 * POST: { campaignSeed: string, tier?: string }
 * Returns: { packId: string }
 *
 * This endpoint creates the initial world_packs row in SQLite
 * which triggers the WebSocket subscription infrastructure.
 */
import { NextResponse } from "next/server";
import { getDb, createWorldStub } from "@mythxengine/storage";
import { z } from "zod";

import { DB_PATH } from "@/lib/data-paths";
import { requireLicense } from "@/lib/license/server";

// Request body validation schema
const StartRequestSchema = z.object({
  campaignSeed: z.string().min(1, "campaignSeed is required"),
  tier: z.enum(["small", "medium", "large"]).default("medium"),
  settings: z
    .object({
      lethality: z.enum(["low", "medium", "high", "brutal"]).optional(),
      magicLevel: z.enum(["none", "rare", "common", "high"]).optional(),
      technologyLevel: z
        .enum(["primitive", "medieval", "renaissance", "industrial", "modern", "futuristic"])
        .optional(),
      supernaturalPresence: z.enum(["subtle", "common", "pervasive"]).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  // License gate — kicks off world generation. Paid feature.
  const gate = await requireLicense(request, "generate_new_world");
  if (!("payload" in gate)) return gate;

  try {
    const body = await request.json();

    // Validate request body with Zod
    const parseResult = StartRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: parseResult.error.errors[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const { campaignSeed, tier } = parseResult.data;

    // Generate a unique pack ID
    const packId = crypto.randomUUID();

    // Create the world_packs row
    const db = getDb(DB_PATH);
    createWorldStub(db, packId, "Generating...", {
      tier,
      status: "generating",
    });

    console.log(`[generate/start] Created world: ${packId} (seed: ${campaignSeed})`);

    return NextResponse.json({ packId });
  } catch (error) {
    console.error("[generate/start] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
