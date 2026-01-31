#!/usr/bin/env npx tsx
/**
 * Migration script to convert session IDs to UUIDs
 *
 * - Renames session files from `name.session.json` to `uuid.session.json`
 * - Updates metadata.id to the new UUID
 * - Preserves original name in metadata.name
 */

import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { z } from "zod";

// Zod schema for session JSON structure (minimal for migration)
const SessionSchema = z.object({
  metadata: z.object({
    id: z.string().optional(),
    name: z.string().optional(),
    legacyId: z.string().optional(),
  }).optional(),
}).passthrough(); // Allow additional fields

type Session = z.infer<typeof SessionSchema>;

const DATA_DIR = process.env.RPG_MCP_DATA_DIR ?? "./data";

// UUID v4 regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUUID(str: string): boolean {
  return UUID_REGEX.test(str);
}

async function migrateSession(filePath: string): Promise<void> {
  const fileName = path.basename(filePath);
  const oldId = fileName.replace(".session.json", "");

  // Skip if already a UUID
  if (isUUID(oldId)) {
    console.log(`  ✓ ${oldId} (already UUID)`);
    return;
  }

  // Read session
  const content = await fs.readFile(filePath, "utf-8");
  const rawSession = JSON.parse(content);

  // Validate session structure
  const parseResult = SessionSchema.safeParse(rawSession);
  if (!parseResult.success) {
    console.log(`  ⚠️ ${oldId}: invalid session structure, skipping`);
    return;
  }

  const session: Session = parseResult.data;

  // Generate new UUID
  const newId = randomUUID();

  // Update metadata (initialize safely if missing)
  const existingMetadata = session.metadata ?? {};
  const originalName = existingMetadata.name ?? oldId;
  session.metadata = {
    ...existingMetadata,
    id: newId,
    name: originalName,
    legacyId: oldId, // Keep reference to old ID
  };

  // Write to new file
  const newFilePath = path.join(DATA_DIR, `${newId}.session.json`);
  await fs.writeFile(newFilePath, JSON.stringify(session, null, 2));

  // Delete old file
  await fs.unlink(filePath);

  console.log(`  ✓ ${oldId} → ${newId} (name: "${originalName}")`);
}

async function main() {
  console.log(`\nMigrating sessions in ${DATA_DIR}...\n`);

  const files = await fs.readdir(DATA_DIR);
  const sessionFiles = files.filter((f) => f.endsWith(".session.json"));

  console.log(`Found ${sessionFiles.length} session files:\n`);

  let migrated = 0;
  let skipped = 0;

  for (const file of sessionFiles) {
    const filePath = path.join(DATA_DIR, file);
    const oldId = file.replace(".session.json", "");

    if (isUUID(oldId)) {
      console.log(`  ✓ ${oldId.slice(0, 8)}... (already UUID)`);
      skipped++;
    } else {
      await migrateSession(filePath);
      migrated++;
    }
  }

  console.log(`\n✅ Migration complete: ${migrated} migrated, ${skipped} skipped\n`);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
