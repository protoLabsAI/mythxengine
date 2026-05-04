import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, updateWorldGeneration } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";
import { requireLicense } from "@/lib/license/server";

/**
 * PATCH /api/worlds/[worldId]/meta
 * Update world pack metadata (name, tagline, aesthetic, settings).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ worldId: string }> }
) {
  // License gate — editing world metadata is paid (edit_world_content).
  const gate = await requireLicense(request, "edit_world_content");
  if (!("payload" in gate)) return gate;

  const { worldId } = await params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Only allow known meta fields
  const allowedFields = ["name", "tagline", "aesthetic", "settings"];
  const updates: Record<string, unknown> = {};
  for (const key of allowedFields) {
    if (key in body) {
      updates[key] = body[key];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: `No valid fields provided. Allowed: ${allowedFields.join(", ")}` },
      { status: 400 }
    );
  }

  try {
    const db = getDb(DB_PATH);
    const compiledJson = getWorldCompiled(db, worldId);

    if (!compiledJson) {
      return NextResponse.json({ error: "World not found" }, { status: 404 });
    }

    let compiled: Record<string, unknown>;
    try {
      compiled = JSON.parse(compiledJson);
    } catch {
      return NextResponse.json({ error: "World has invalid compiled data" }, { status: 500 });
    }

    // Merge into the meta field
    const existingMeta = (compiled.meta as Record<string, unknown>) ?? {};
    const updatedMeta = { ...existingMeta, ...updates };
    compiled.meta = updatedMeta;

    updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });

    // Also update top-level name/tagline columns in world_packs table
    const columnUpdates: string[] = [];
    const columnValues: unknown[] = [];

    if (typeof updates.name === "string") {
      columnUpdates.push("name = ?");
      columnValues.push(updates.name);
    }
    if (typeof updates.tagline === "string") {
      columnUpdates.push("tagline = ?");
      columnValues.push(updates.tagline);
    }

    if (columnUpdates.length > 0) {
      columnUpdates.push("updated_at = ?");
      columnValues.push(new Date().toISOString());
      columnValues.push(worldId);

      const stmt = db.prepare(`UPDATE world_packs SET ${columnUpdates.join(", ")} WHERE id = ?`);
      stmt.run(...columnValues);
    }

    return NextResponse.json(updatedMeta);
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/meta] PATCH Error:`, err);
    return NextResponse.json({ error: "Failed to update meta" }, { status: 500 });
  }
}
