import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";
import { getWorldMediaManager } from "@/lib/sqlite-tool-context";
import { isEntityType, invalidTypeError } from "@/lib/world-entities";
import { requireLicense } from "@/lib/license/server";
import {
  uploadEntityImage,
  isImageGeneratableType,
  EntityImageGenError,
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  SUPPORTED_ENTITY_IMAGE_TYPES,
} from "@/lib/entity-image-gen";

// Same query-boundary Zod check as the generate route — entityId is
// required and must be non-empty. Type stays imperative so the
// unsupported-type response can carry the curated `supported: [...]` list.
const QuerySchema = z.object({
  entityId: z.string().min(1, "`entityId` query param is required"),
  // See entity-image route — `?pending=true` stages the upload as a
  // preview without overwriting the canonical image.
  pending: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v === "true"),
});

/**
 * POST /api/worlds/[worldId]/entity-image/upload?type=npcs&entityId=captain-ravens
 *
 * multipart/form-data with a `file` field. Accepts PNG/JPEG/WebP up to
 * MAX_UPLOAD_BYTES and stores the file as the canonical role image
 * (portrait/scene/icon/banner per the entity type's config), replacing
 * any previous same-role image. Mirrors the generate route's contract
 * so UI code can swap between the two without restructuring.
 *
 * Image-bearing types only — encounters/conditions/situations/arcs
 * return 400 (no canonical art role).
 *
 * Returns `{ imageUrl, role, sizeBytes }` on success.
 */
export async function POST(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  // License gate — uploading entity images is gated under image_generation.
  const gate = await requireLicense(request, "image_generation");
  if (!("payload" in gate)) return gate;

  const { worldId } = await params;
  const { searchParams } = new URL(request.url);
  const rawType = searchParams.get("type");

  if (!isEntityType(rawType)) {
    return NextResponse.json(invalidTypeError(rawType), { status: 400 });
  }
  const type = rawType;
  if (!isImageGeneratableType(type)) {
    return NextResponse.json(
      {
        error: `Image upload is not supported for entity type '${type}'`,
        supported: SUPPORTED_ENTITY_IMAGE_TYPES,
      },
      { status: 400 }
    );
  }

  const queryParsed = QuerySchema.safeParse({
    entityId: searchParams.get("entityId"),
    pending: searchParams.get("pending"),
  });
  if (!queryParsed.success) {
    return NextResponse.json(
      { error: queryParsed.error.issues[0]?.message ?? "Invalid query" },
      { status: 400 }
    );
  }

  // Parse multipart. Next.js's Request.formData() handles this; we read
  // the `file` part and reject anything that isn't a Blob with a
  // recognized image MIME type. The helper re-validates size / mime /
  // empty payload — keeping the route a thin transport adapter.
  let file: File | null = null;
  try {
    const formData = await request.formData();
    const f = formData.get("file");
    if (f instanceof File) file = f;
  } catch (err) {
    console.error(
      `[entity-image-upload] formData parse failed for ${type}/${queryParsed.data.entityId}:`,
      err
    );
    return NextResponse.json({ error: "Invalid multipart body" }, { status: 400 });
  }

  if (!file) {
    return NextResponse.json({ error: "Multipart `file` field is required" }, { status: 400 });
  }

  // Cheap pre-check before reading the buffer: if the declared size is
  // already over the limit, reject without buffering. The helper
  // re-checks after read in case Content-Length was wrong.
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      {
        error: `Uploaded file exceeds ${MAX_UPLOAD_BYTES} bytes`,
        maxBytes: MAX_UPLOAD_BYTES,
      },
      { status: 400 }
    );
  }

  const imageBuffer = Buffer.from(await file.arrayBuffer());

  try {
    const result = await uploadEntityImage({
      worldId,
      entityType: type,
      entityId: queryParsed.data.entityId,
      imageBuffer,
      mimeType: file.type,
      db: getDb(DB_PATH),
      worldMedia: getWorldMediaManager(),
      pending: queryParsed.data.pending,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof EntityImageGenError) {
      // For INVALID_UPLOAD we surface the allowed types so the client
      // can render a helpful error without needing to know the constants.
      if (err.code === "INVALID_UPLOAD") {
        return NextResponse.json(
          { error: err.message, allowed: ALLOWED_UPLOAD_MIME_TYPES, maxBytes: MAX_UPLOAD_BYTES },
          { status: err.status }
        );
      }
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error(`[entity-image-upload] Failed for ${type}/${queryParsed.data.entityId}:`, err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
