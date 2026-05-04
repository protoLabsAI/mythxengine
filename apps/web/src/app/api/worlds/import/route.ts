/**
 * World Pack Import API
 *
 * POST /api/worlds/import
 * Upload a world pack JSON file to import into SQLite.
 *
 * Body: JSON world pack data OR multipart form with 'file' field
 * Query params:
 *   - upsert=true: Update existing world pack instead of skipping
 *   - packId=xxx: Override the pack ID (create as new)
 *   - status=draft|published: Set status (default: published)
 */

import { NextRequest, NextResponse } from "next/server";
import { getDb, worldExists, createWorldStub, updateWorldGeneration } from "@mythxengine/storage";
import { z } from "zod";
import { requireLicense } from "@/lib/license/server";
// Inline world pack validation (replaces deleted world-pack-importer.ts)
interface WorldPackFile {
  meta: { id: string; name: string; tagline?: string; tier?: string };
  [key: string]: unknown;
}

function validateWorldPack(data: unknown): { valid: boolean; error?: string } {
  if (!data || typeof data !== "object") return { valid: false, error: "Not an object" };
  const obj = data as Record<string, unknown>;
  if (!obj.meta || typeof obj.meta !== "object")
    return { valid: false, error: "Missing meta field" };
  const meta = obj.meta as Record<string, unknown>;
  if (!meta.id || typeof meta.id !== "string") return { valid: false, error: "Missing meta.id" };
  if (!meta.name || typeof meta.name !== "string")
    return { valid: false, error: "Missing meta.name" };
  return { valid: true };
}

import { DB_PATH } from "@/lib/data-paths";

// Query params schema
const ImportQuerySchema = z.object({
  upsert: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  packId: z.string().min(1).optional(),
  status: z.enum(["draft", "published", "generating"]).optional().default("published"),
});

export async function POST(req: NextRequest) {
  // License gate — importing a world pack is paid (its own §6 gate).
  // GET (list pending) elsewhere stays DEMO_OK; only the upload is paid.
  const gate = await requireLicense(req, "import_world_pack");
  if (!("payload" in gate)) return gate;

  try {
    // Validate query params
    const queryParams = {
      upsert: req.nextUrl.searchParams.get("upsert") ?? undefined,
      packId: req.nextUrl.searchParams.get("packId") ?? undefined,
      status: req.nextUrl.searchParams.get("status") ?? undefined,
    };

    const queryResult = ImportQuerySchema.safeParse(queryParams);
    if (!queryResult.success) {
      return NextResponse.json(
        {
          error: "Invalid query parameters",
          details: queryResult.error.format(),
        },
        { status: 400 }
      );
    }

    const { upsert, packId: overridePackId, status } = queryResult.data;

    // Get JSON content - handle both raw JSON and multipart form
    let jsonString: string;

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      // Handle file upload
      const formData = await req.formData();
      const file = formData.get("file");

      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: 'No file provided. Use form field "file".' },
          { status: 400 }
        );
      }

      if (!file.name.endsWith(".json")) {
        return NextResponse.json({ error: "File must be a .json file" }, { status: 400 });
      }

      jsonString = await file.text();
    } else {
      // Handle raw JSON body
      jsonString = await req.text();
    }

    if (!jsonString.trim()) {
      return NextResponse.json({ error: "Empty request body" }, { status: 400 });
    }

    // Parse JSON
    let data: unknown;
    try {
      data = JSON.parse(jsonString);
    } catch {
      return NextResponse.json({ error: "Invalid JSON", packId: "unknown" }, { status: 400 });
    }

    // Validate structure
    const validation = validateWorldPack(data);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error, packId: "unknown" }, { status: 400 });
    }

    const pack = data as WorldPackFile;
    const packId = overridePackId || pack.meta.id;

    const db = getDb(DB_PATH);

    // Check if world pack already exists
    const exists = worldExists(db, packId);

    if (exists && !upsert) {
      return NextResponse.json({
        success: true,
        packId,
        action: "skipped",
        message: `World pack "${packId}" already exists (use ?upsert=true to update)`,
      });
    }

    if (exists) {
      // Update existing
      updateWorldGeneration(db, packId, {
        status,
        compiled: jsonString,
      });

      return NextResponse.json({
        success: true,
        packId,
        action: "updated",
        message: `World pack "${packId}" updated successfully`,
      });
    }

    // Create new world pack
    createWorldStub(db, packId, pack.meta.name, {
      tier: pack.meta.tier || "medium",
      tagline: pack.meta.tagline,
      status,
    });
    updateWorldGeneration(db, packId, {
      status,
      compiled: jsonString,
    });

    return NextResponse.json({
      success: true,
      packId,
      action: "created",
      message: `World pack "${packId}" imported successfully`,
    });
  } catch (err) {
    console.error("World pack import error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Import failed" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/worlds/import
 * Returns usage instructions
 */
export async function GET() {
  return NextResponse.json({
    endpoint: "/api/worlds/import",
    method: "POST",
    description: "Import a world pack JSON file",
    usage: {
      "Raw JSON": {
        contentType: "application/json",
        body: '{ "meta": { "id": "...", "name": "..." }, ... }',
      },
      "File Upload": {
        contentType: "multipart/form-data",
        body: 'Form field "file" with .json file',
      },
    },
    queryParams: {
      upsert: "true to update existing world pack (default: false)",
      packId: "Override the pack ID from the file",
      status: "draft | published (default: published)",
    },
    examples: {
      curl: {
        rawJson:
          'curl -X POST http://localhost:3000/api/worlds/import -H "Content-Type: application/json" -d @world.json',
        fileUpload: 'curl -X POST http://localhost:3000/api/worlds/import -F "file=@world.json"',
        withUpsert:
          'curl -X POST "http://localhost:3000/api/worlds/import?upsert=true" -d @world.json',
      },
    },
  });
}
