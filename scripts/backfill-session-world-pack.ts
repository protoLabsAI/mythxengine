#!/usr/bin/env npx tsx
/**
 * Backfill Session World Pack IDs
 *
 * One-time migration script to populate worldPackId for existing sessions.
 * Infers worldPackId from session naming conventions.
 *
 * Usage: npx tsx scripts/backfill-session-world-pack.ts [--dry-run]
 */

import { readFile, writeFile, readdir } from "fs/promises";
import { join } from "path";
import { z } from "zod";

// Zod schema for session JSON structure (minimal for migration)
const SessionSchema = z.object({
  worldPackId: z.string().optional(),
  metadata: z.object({
    id: z.string(),
    name: z.string().optional(),
    updatedAt: z.string().optional(),
  }).optional(),
}).passthrough(); // Allow additional fields

type Session = z.infer<typeof SessionSchema>;

const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const WORLDS_DIR = join(DATA_DIR, "worlds");

// Session name patterns to world pack ID mappings
const SESSION_TO_WORLD_MAP: Record<string, string> = {
  "alpha-complex": "alpha-complex",
  "bar-citizen": "bar-citizen",
  "dark-fantasy": "ashen-dominion",
  "deep-space-dread": "hadal-silence",
  "simpsons-underworld": "springfield-underworld",
  "springfield": "springfield-underworld",
};

async function getWorldPacks(): Promise<Set<string>> {
  try {
    const files = await readdir(WORLDS_DIR);
    return new Set(
      files
        .filter((f) => f.endsWith(".world.json"))
        .map((f) => f.replace(".world.json", ""))
    );
  } catch {
    return new Set();
  }
}

async function getSessions(): Promise<string[]> {
  try {
    const files = await readdir(DATA_DIR);
    return files
      .filter((f) => f.endsWith(".session.json"))
      .map((f) => f.replace(".session.json", ""));
  } catch {
    return [];
  }
}

function inferWorldPackId(sessionId: string, availableWorlds: Set<string>): string | null {
  // Check explicit mappings first
  for (const [pattern, worldId] of Object.entries(SESSION_TO_WORLD_MAP)) {
    if (sessionId.startsWith(pattern) && availableWorlds.has(worldId)) {
      return worldId;
    }
  }

  // Try direct match (session-id without -XX suffix)
  const baseId = sessionId.replace(/-\d+$/, "");
  if (availableWorlds.has(baseId)) {
    return baseId;
  }

  return null;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  console.log("🔍 Backfill Session World Pack IDs");
  console.log(`   Data directory: ${DATA_DIR}`);
  console.log(`   Mode: ${dryRun ? "DRY RUN" : "LIVE"}\n`);

  const worldPacks = await getWorldPacks();
  console.log(`📦 Found ${worldPacks.size} world packs:`);
  for (const id of worldPacks) {
    console.log(`   - ${id}`);
  }
  console.log();

  const sessionIds = await getSessions();
  console.log(`📋 Found ${sessionIds.length} sessions\n`);

  let updated = 0;
  let skipped = 0;
  let noMatch = 0;

  for (const sessionId of sessionIds) {
    const sessionPath = join(DATA_DIR, `${sessionId}.session.json`);

    try {
      const content = await readFile(sessionPath, "utf-8");
      const rawSession = JSON.parse(content);

      // Validate session structure
      const parseResult = SessionSchema.safeParse(rawSession);
      if (!parseResult.success) {
        console.log(`⚠️  ${sessionId}: invalid session structure, skipping`);
        skipped++;
        continue;
      }

      const session: Session = parseResult.data;

      // Skip if already has worldPackId
      if (session.worldPackId) {
        console.log(`⏭️  ${sessionId}: already has worldPackId="${session.worldPackId}"`);
        skipped++;
        continue;
      }

      // Infer world pack ID
      const inferredWorldPackId = inferWorldPackId(sessionId, worldPacks);

      if (!inferredWorldPackId) {
        console.log(`❓ ${sessionId}: no matching world pack found`);
        noMatch++;
        continue;
      }

      console.log(`✅ ${sessionId}: → ${inferredWorldPackId}`);

      if (!dryRun) {
        session.worldPackId = inferredWorldPackId;
        // Initialize metadata if missing, then update
        session.metadata = {
          id: session.metadata?.id ?? sessionId,
          name: session.metadata?.name,
          ...session.metadata,
          updatedAt: new Date().toISOString(),
        };
        await writeFile(sessionPath, JSON.stringify(session, null, 2), "utf-8");
      }

      updated++;
    } catch (error) {
      console.error(`❌ ${sessionId}: ${error}`);
    }
  }

  console.log("\n📊 Summary:");
  console.log(`   Updated: ${updated}`);
  console.log(`   Skipped (already set): ${skipped}`);
  console.log(`   No match: ${noMatch}`);

  if (dryRun && updated > 0) {
    console.log("\n💡 Run without --dry-run to apply changes");
  }
}

main().catch(console.error);
