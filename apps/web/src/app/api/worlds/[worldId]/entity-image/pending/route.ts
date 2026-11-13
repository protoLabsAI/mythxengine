import { NextResponse } from "next/server";
import { z } from "zod";
import { getWorldMediaManager } from "@/lib/sqlite-tool-context";
import { isEntityType, invalidTypeError, singularOf } from "@/lib/world-entities";
import {
  isImageGeneratableType,
  SUPPORTED_ENTITY_IMAGE_TYPES,
  ENTITY_IMAGE_ROLE,
} from "@/lib/entity-image-gen";
import { requireLicense } from "@/lib/license/server";

// Both query params validated through Zod so the boundary contract is
// in one typed step. `message` sets a single error for every failure
// mode on the field and is accepted by both zod 3.25 and zod 4 (zod 4
// dropped the old required-error option). It covers the `null` that
// `searchParams.get` returns for an absent param — where `min(1)` alone
// would produce a generic invalid-type message rather than the
// required-param one.
const QuerySchema = z.object({
  type: z.string({ message: "`type` query param is required" }),
  entityId: z
    .string({ message: "`entityId` query param is required" })
    .trim()
    .min(1, "`entityId` query param is required"),
});

/**
 * POST /api/worlds/[worldId]/entity-image/pending?type=npcs&entityId=ravens
 *
 * Promote the staged pending image for (type, entityId, role) into the
 * canonical slot. Atomic: replaces the previous selection under the
 * manifest lock, retaining its immutable file for history. Returns `{ promoted: true, mediaId,
 * imageUrl, role }` on success, `{ promoted: false }` (HTTP 404) when
 * there's nothing pending for that tuple.
 *
 * The role is derived from the entity type's image config — every
 * image-bearing type has exactly one canonical role today, so callers
 * don't need to specify it.
 *
 * DELETE /api/worlds/[worldId]/entity-image/pending?type=npcs&entityId=ravens
 *
 * Discard the staged pending image for the same tuple. Returns
 * `{ discarded: true }` on success, `{ discarded: false }` (HTTP 404)
 * when there's nothing pending. Canonical image is untouched in both
 * cases.
 */
function parseQuery(request: Request) {
  const { searchParams } = new URL(request.url);
  const queryParsed = QuerySchema.safeParse({
    type: searchParams.get("type"),
    entityId: searchParams.get("entityId"),
  });
  if (!queryParsed.success) {
    return {
      error: { error: queryParsed.error.issues[0]?.message ?? "Invalid query" },
      status: 400 as const,
    };
  }
  const rawType = queryParsed.data.type;
  // Branded type-validation runs after Zod accepts the string shape:
  // isEntityType narrows to the union and isImageGeneratableType
  // gates on which entities have a canonical image role. Two-step so
  // each error case carries its own informative payload.
  if (!isEntityType(rawType)) {
    return { error: invalidTypeError(rawType), status: 400 as const };
  }
  if (!isImageGeneratableType(rawType)) {
    return {
      error: {
        error: `Image staging is not supported for entity type '${rawType}'`,
        supported: SUPPORTED_ENTITY_IMAGE_TYPES,
      },
      status: 400 as const,
    };
  }
  const role = ENTITY_IMAGE_ROLE[rawType];
  if (!role) {
    // Defensive — isImageGeneratableType already gated this. If a future
    // entry is ever added to ENTITY_IMAGE_CONFIG without a role this
    // surfaces as a 500 rather than silently calling getPending with
    // role=undefined.
    return {
      error: { error: `No image role configured for type '${rawType}'` },
      status: 500 as const,
    };
  }
  return {
    type: rawType,
    entityId: queryParsed.data.entityId,
    role,
    singular: singularOf(rawType),
  };
}

export async function POST(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  // License gate — promoting a pending image to canonical is part of
  // the image-generation workflow.
  const gate = await requireLicense(request, "image_generation");
  if (!("payload" in gate)) return gate;

  const { worldId } = await params;
  const parsed = parseQuery(request);
  if ("error" in parsed) {
    return NextResponse.json(parsed.error, { status: parsed.status });
  }

  const worldMedia = getWorldMediaManager();
  try {
    const promoted = await worldMedia.promotePending(
      worldId,
      parsed.singular,
      parsed.entityId,
      parsed.role
    );
    if (!promoted) {
      return NextResponse.json(
        { promoted: false, error: "No pending image to promote" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      promoted: true,
      mediaId: promoted.id,
      imageUrl: `/api/media/world/${worldId}/${promoted.filename}`,
      role: parsed.role,
    });
  } catch (err) {
    console.error(
      `[entity-image-pending] promote failed for ${parsed.type}/${parsed.entityId}:`,
      err
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ worldId: string }> }
) {
  // License gate — discarding a pending image is part of the
  // image-generation workflow (preview/discard cycle).
  const gate = await requireLicense(request, "image_generation");
  if (!("payload" in gate)) return gate;

  const { worldId } = await params;
  const parsed = parseQuery(request);
  if ("error" in parsed) {
    return NextResponse.json(parsed.error, { status: parsed.status });
  }

  const worldMedia = getWorldMediaManager();
  try {
    const discarded = await worldMedia.discardPending(
      worldId,
      parsed.singular,
      parsed.entityId,
      parsed.role
    );
    if (!discarded) {
      return NextResponse.json(
        { discarded: false, error: "No pending image to discard" },
        { status: 404 }
      );
    }
    return NextResponse.json({ discarded: true });
  } catch (err) {
    console.error(
      `[entity-image-pending] discard failed for ${parsed.type}/${parsed.entityId}:`,
      err
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
