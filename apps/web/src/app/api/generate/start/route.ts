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
import { getDb, createWorldStub, consumeQuota, getQuotaUsed } from "@mythxengine/storage";
import { z } from "zod";

import { DB_PATH } from "@/lib/data-paths";
import {
  requireLicenseOrQuota,
  isQuotaPass,
  FREE_QUOTAS,
  paymentRequiredResponse,
} from "@/lib/license/server";

class QuotaRaceLost extends Error {
  readonly isQuotaRace = true as const;
  constructor() {
    super("quota_race_lost");
  }
}
function isQuotaRaceError(err: unknown): err is QuotaRaceLost {
  return typeof err === "object" && err !== null && (err as QuotaRaceLost).isQuotaRace === true;
}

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
  // License gate — kicks off world generation. Paid feature, with one
  // free `generate_new_world` slot per install (see FREE_QUOTAS). The
  // quota is consumed after `createWorldStub` succeeds so a failed
  // stub-write doesn't burn the demo user's only chance.
  const db = getDb(DB_PATH);
  const gate = await requireLicenseOrQuota(request, "generate_new_world", { db });
  if (gate instanceof NextResponse) return gate;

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

    // Atomic quota verify + consume + stub write. Re-checking quota
    // inside the transaction defends against the race where two
    // concurrent demo POSTs both pass the gate-time check (await
    // boundaries between gate read and consume) and both create stubs.
    // The agent run happens in /api/generate/run; if THAT fails the
    // user keeps the stub and can retry against it without re-paying.
    const tryStart = db.transaction(() => {
      if (isQuotaPass(gate)) {
        const used = getQuotaUsed(db, gate.gate);
        if (used >= FREE_QUOTAS[gate.gate]) {
          throw new QuotaRaceLost();
        }
      }
      createWorldStub(db, packId, "Generating...", {
        tier,
        status: "generating",
      });
      if (isQuotaPass(gate)) {
        consumeQuota(db, gate.gate);
      }
    });

    try {
      tryStart();
    } catch (err) {
      if (isQuotaRaceError(err)) {
        return paymentRequiredResponse("generate_new_world");
      }
      throw err;
    }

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
