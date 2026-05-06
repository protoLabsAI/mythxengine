/**
 * /api/generate/start - Create a world_packs row and return packId
 *
 * POST: { campaignSeed: string, tier?: string, settings?: ... }
 * Returns: { packId: string }
 *
 * This endpoint creates the initial world_packs row in SQLite
 * which triggers the WebSocket subscription infrastructure.
 *
 * Two demo-paywall concerns intersect here:
 *
 * 1) Quota consume. Demo users get one alive `generate_new_world`
 *    pack at a time (see FREE_QUOTAS). The quota is "consumed" by
 *    stamping `world_packs.quota_gate` on the inserted row — the
 *    pack itself IS the receipt. Deleting the pack later refunds
 *    the slot automatically (no counter to reconcile).
 *
 * 2) Input lockdown. Demo users shouldn't be able to turn one slot
 *    into unlimited regenerations by varying `campaignSeed` between
 *    /run calls. We hash the (campaignSeed, tier, settings) tuple
 *    here and store it on the row; /api/generate/run validates that
 *    incoming inputs match for unlicensed callers.
 *
 * Both writes happen inside the same SQLite transaction as
 * `createWorldStub` so a successful stub guarantees the receipt +
 * hash are also durable, and a failed stub leaves nothing behind.
 */
import { createHash } from "crypto";
import { NextResponse } from "next/server";
import {
  getDb,
  createWorldStub,
  countQuotaConsumed,
  setPackQuotaGate,
  setPackStartInputHash,
} from "@mythxengine/storage";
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

type StartInput = z.infer<typeof StartRequestSchema>;

/**
 * Canonical hash of the inputs that drive a generation run. Sorting
 * the JSON keys makes the encoding stable across object-property
 * insertion order so a retry with the same logical inputs always
 * matches even if the client serialized them differently.
 */
export function hashStartInput(input: Pick<StartInput, "campaignSeed" | "tier" | "settings">) {
  const settings = input.settings ?? {};
  const sortedSettings: Record<string, unknown> = {};
  for (const k of Object.keys(settings).sort()) {
    sortedSettings[k] = (settings as Record<string, unknown>)[k];
  }
  const canonical = JSON.stringify({
    campaignSeed: input.campaignSeed,
    tier: input.tier,
    settings: sortedSettings,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function POST(request: Request) {
  const db = getDb(DB_PATH);
  const gate = await requireLicenseOrQuota(request, "generate_new_world", { db });
  if (gate instanceof NextResponse) return gate;

  try {
    const body = await request.json();

    const parseResult = StartRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: parseResult.error.errors[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const { campaignSeed, tier, settings } = parseResult.data;
    const inputHash = hashStartInput({ campaignSeed, tier, settings });

    const packId = crypto.randomUUID();

    // Atomic quota verify + stub insert + receipt + input-hash stamp.
    // Re-checking quota inside the transaction defends against the
    // race where two concurrent demo POSTs both pass the gate-time
    // check before either writes its receipt.
    const tryStart = db.transaction(() => {
      if (isQuotaPass(gate)) {
        const consumed = countQuotaConsumed(db, gate.gate);
        if (consumed >= FREE_QUOTAS[gate.gate]) {
          throw new QuotaRaceLost();
        }
      }
      createWorldStub(db, packId, "Generating...", {
        tier,
        status: "generating",
      });
      if (isQuotaPass(gate)) {
        setPackQuotaGate(db, packId, gate.gate);
      }
      setPackStartInputHash(db, packId, inputHash);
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
