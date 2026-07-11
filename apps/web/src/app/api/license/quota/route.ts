/**
 * GET /api/license/quota
 *
 * Returns the install's free-tier usage snapshot — what each gate
 * allows under the demo, how much is currently consumed, and how
 * much is left. The client-side worlds page reads this so it can
 * show the "Generate World" CTA when the user still has their free
 * slot, even without a license.
 *
 * "Consumed" is derived from `world_packs.quota_gate` — each alive
 * pack stamped with the gate id counts as one consumed slot. So
 * deleting a quota-backed pack drops the count and refunds the slot
 * automatically.
 *
 * Response shape:
 *   {
 *     "generate_new_world": { used: 0, free: 1, remaining: 1 },
 *     "image_generation":   { used: 0, free: 0, remaining: 0 },
 *     ...
 *   }
 *
 * No auth: the quota is per-install, lives in the local SQLite, and
 * is meaningless to anyone who isn't this install. Reading it doesn't
 * leak anything sensitive.
 *
 * See docs/license-system-spec.md §6.
 */

import { NextResponse } from "next/server";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { countQuotaConsumed } from "@mythxengine/license-store";
import { FREE_QUOTAS, type ServerGateId } from "@/lib/license/server";

export async function GET() {
  try {
    const db = getSharedDb();

    const out: Record<ServerGateId, { used: number; free: number; remaining: number }> = {
      multiplayer: { used: 0, free: 0, remaining: 0 },
      export_world_pack: { used: 0, free: 0, remaining: 0 },
      import_world_pack: { used: 0, free: 0, remaining: 0 },
      generate_new_world: { used: 0, free: 0, remaining: 0 },
      create_blank_world: { used: 0, free: 0, remaining: 0 },
      duplicate_world: { used: 0, free: 0, remaining: 0 },
      edit_world_content: { used: 0, free: 0, remaining: 0 },
      image_generation: { used: 0, free: 0, remaining: 0 },
    };

    for (const gate of Object.keys(FREE_QUOTAS) as ServerGateId[]) {
      const used = countQuotaConsumed(db, gate);
      const free = FREE_QUOTAS[gate];
      out[gate] = {
        used,
        free,
        remaining: Math.max(0, free - used),
      };
    }

    return NextResponse.json(out);
  } catch (err) {
    console.error("[/api/license/quota] GET failed:", err);
    return NextResponse.json({ error: "Failed to read quota" }, { status: 500 });
  }
}
