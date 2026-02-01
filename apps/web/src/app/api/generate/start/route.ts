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
import config from "@/payload.config";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { campaignSeed, tier = "medium" } = body;

    if (!campaignSeed || typeof campaignSeed !== "string") {
      return NextResponse.json(
        { error: "campaignSeed is required" },
        { status: 400 }
      );
    }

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
