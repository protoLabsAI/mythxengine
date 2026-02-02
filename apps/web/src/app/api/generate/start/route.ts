/**
 * /api/generate/start - Create a Worlds doc and return packId
 *
 * POST: { campaignSeed: string, tier?: string }
 * Returns: { packId: string }
 *
 * This endpoint creates the initial Worlds document in Payload
 * which triggers the WebSocket subscription infrastructure.
 */
import { NextResponse } from "next/server";
import { getPayload } from "payload";
import { z } from "zod";
import config from "@/payload.config";

// Request body validation schema
const StartRequestSchema = z.object({
  campaignSeed: z.string().min(1, "campaignSeed is required"),
  tier: z.enum(["small", "medium", "large"]).default("medium"),
});

export async function POST(request: Request) {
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

    // Get Payload instance
    const payload = await getPayload({ config });

    // Create the Worlds document
    await payload.create({
      collection: "worlds",
      data: {
        packId,
        name: "Generating...",
        campaignSeed,
        tier,
        status: "generating",
        generationPhase: "seed",
        generationProgress: 0,
      },
    });

    console.log(`[generate/start] Created world: ${packId}`);

    return NextResponse.json({ packId });
  } catch (error) {
    console.error("[generate/start] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
