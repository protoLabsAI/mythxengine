/**
 * Shared image-generation helper for world-pack entities.
 *
 * Wraps the pixelgen call + WorldMediaManager save pattern that was
 * previously inlined only in the archetype-image route. Each supported
 * entity type has a config record (role, dimensions, prompt template)
 * so adding a new type means adding one line to ENTITY_IMAGE_CONFIG —
 * not duplicating the whole route handler.
 *
 * Usage:
 *   const result = await generateEntityImage({
 *     worldId, entityType: "monster", entityId: "wraith",
 *     db, worldMedia,
 *   });
 *   // result is { imageUrl, seed, prompt } on success, or throws.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import type { Database } from "@mythxengine/storage";
import type { WorldMediaManager } from "@mythxengine/storage";
import { getWorldCompiled } from "@mythxengine/storage";
import { singularOf, type EntityType } from "./world-entities";

// Minimal shape for what buildPrompt reads off the entity. The compiled
// pack JSON is large and varies per type; we only need the few string
// fields here, so validate just those instead of the whole pack. Anything
// extra is preserved as unknown — strict() would needlessly reject pack
// shapes that carry bonus fields per type.
const EntityForPromptSchema = z
  .object({
    name: z.string().optional(),
    description: z.string().optional(),
    visualDescription: z.string().optional(),
  })
  .passthrough();

const CompiledPackShapeSchema = z
  .object({
    meta: z
      .object({
        aesthetic: z.object({ visualStyle: z.string().optional() }).passthrough().optional(),
      })
      .passthrough()
      .optional(),
  })
  .catchall(z.unknown());

import { getRuntimeImageGenConfig } from "@/server/imagegen-config";

const DEFAULT_NEGATIVE_PROMPT =
  "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality";
const BASE_STYLE = "16-bit pixel art, retro RPG style";

/**
 * Per-entity-type image config. Centralized here so the route handler
 * is type-agnostic — adding a new image-bearing entity type means
 * adding a row, not writing a route.
 *
 * `width`/`height` defaults match Pixelgen's optimal latent grid. Items
 * are square low-res for icon UX; banners are wide; portraits are
 * square mid-res. Monsters use the same shape as portraits but emphasize
 * full-creature framing in the prompt.
 *
 * `promptSuffix` is appended after the entity's name + first appearance
 * sentence; it nudges Pixelgen toward the right composition for the role.
 */
interface EntityImageConfig {
  role: "portrait" | "scene" | "icon" | "banner";
  width: number;
  height: number;
  promptSuffix: string;
}

const ENTITY_IMAGE_CONFIG: Partial<Record<EntityType, EntityImageConfig>> = {
  archetypes: {
    role: "portrait",
    width: 768,
    height: 768,
    promptSuffix: "bust shot, detailed face, fantasy character",
  },
  npcs: {
    role: "portrait",
    width: 768,
    height: 768,
    promptSuffix: "bust shot, detailed face, in-character",
  },
  monsters: {
    role: "portrait",
    width: 768,
    height: 768,
    promptSuffix: "creature illustration, full body, menacing",
  },
  locations: {
    role: "scene",
    width: 1024,
    height: 640,
    promptSuffix: "environmental scene, wide composition, atmospheric",
  },
  items: {
    role: "icon",
    width: 512,
    height: 512,
    promptSuffix: "item icon, isolated on plain dark background, top-down or 3/4 view",
  },
  factions: {
    role: "banner",
    width: 1024,
    height: 512,
    promptSuffix: "heraldic banner, faction emblem, symbolic",
  },
};

export function isImageGeneratableType(type: EntityType): boolean {
  return type in ENTITY_IMAGE_CONFIG;
}

/**
 * Per-type canonical role lookup. Derived from ENTITY_IMAGE_CONFIG so
 * the pending-promote/discard route can resolve the role tuple from
 * just the entity type without re-importing the full config or
 * threading the role through the URL.
 */
export const ENTITY_IMAGE_ROLE: Partial<Record<EntityType, EntityImageConfig["role"]>> =
  Object.fromEntries(
    Object.entries(ENTITY_IMAGE_CONFIG).map(([type, cfg]) => [type, cfg.role])
  ) as Partial<Record<EntityType, EntityImageConfig["role"]>>;

/**
 * Canonical list of entity types that support image generation.
 * Derived from ENTITY_IMAGE_CONFIG so the route's "supported" 400
 * payload and the UI's image-gen affordances stay in sync with the
 * config instead of duplicating it.
 */
export const SUPPORTED_ENTITY_IMAGE_TYPES: readonly EntityType[] = Object.keys(
  ENTITY_IMAGE_CONFIG
) as EntityType[];

/**
 * Sanitize an entity id for use in a filesystem filename. The id is a
 * server-generated slug or UUID in normal flows, but defense in depth
 * against any path-traversal characters that might slip through (eg.
 * `..`, `/`, `\`, leading dot, control chars) lets us safely stitch
 * the value into `<type>_<id>_<role>_<seed>.png` and pass it to
 * WorldMediaManager.save which joins it into a directory path.
 */
function sanitizeForFilename(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9_-]/g, "_") // strip /, ., \, spaces, control chars
    .replace(/^_+|_+$/g, "") // no leading/trailing underscores
    .slice(0, 32);
}

export interface GenerateEntityImageInput {
  worldId: string;
  entityType: EntityType;
  entityId: string;
  db: Database;
  worldMedia: WorldMediaManager;
  /** Pixelgen request timeout in ms. Defaults to 30s. */
  timeoutMs?: number;
  /**
   * If true, persist the result as a PENDING preview that the user must
   * explicitly approve via the promote endpoint. The canonical image
   * for the same (entityType, entityId, role) tuple is left untouched
   * — `listByEntity` (and therefore the editor's normal hydration)
   * keeps showing it. The modal flow opts in here so the user never
   * loses the previous image until they accept the new one.
   */
  pending?: boolean;
}

export interface GenerateEntityImageResult {
  imageUrl: string;
  seed: number;
  prompt: string;
  role: EntityImageConfig["role"];
  mediaId: string;
  pending: boolean;
}

/**
 * Stable discriminator for the failure modes generateEntityImage() and
 * uploadEntityImage() raise. Routes branch on this rather than message
 * text — message text is for humans and shouldn't drive control flow.
 *
 *   UNSUPPORTED_TYPE — entity type doesn't have an image config
 *   WORLD_NOT_FOUND  — pack id doesn't resolve
 *   WORLD_MALFORMED  — pack JSON parses but fails the minimal schema check
 *   ENTITY_NOT_FOUND — entity id missing in the pack's bucket
 *   PIXELGEN_FAILED  — upstream image service returned non-OK or rejected
 *   IMAGE_GEN_UNAVAILABLE — no image service configured (Settings or PIXELGEN_URL)
 *   INVALID_UPLOAD   — uploaded file failed mime/size/empty validation
 */
export type EntityImageGenErrorCode =
  | "UNSUPPORTED_TYPE"
  | "WORLD_NOT_FOUND"
  | "WORLD_MALFORMED"
  | "ENTITY_NOT_FOUND"
  | "PIXELGEN_FAILED"
  | "IMAGE_GEN_UNAVAILABLE"
  | "INVALID_UPLOAD";

export class EntityImageGenError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: EntityImageGenErrorCode
  ) {
    super(message);
    this.name = "EntityImageGenError";
  }
}

/**
 * Generate an image for a single entity. Throws EntityImageGenError on
 * any expected failure (404 entity not found, 502 pixelgen down, 400
 * unsupported type) so the route handler can map directly to a response
 * status. Other errors propagate as 500s.
 */
export async function generateEntityImage(
  input: GenerateEntityImageInput
): Promise<GenerateEntityImageResult> {
  const {
    worldId,
    entityType,
    entityId,
    db,
    worldMedia,
    timeoutMs = 30_000,
    pending = false,
  } = input;

  const config = ENTITY_IMAGE_CONFIG[entityType];
  if (!config) {
    throw new EntityImageGenError(
      `Image generation is not supported for entity type '${entityType}'`,
      400,
      "UNSUPPORTED_TYPE"
    );
  }

  const compiledJson = getWorldCompiled(db, worldId);
  if (!compiledJson) {
    throw new EntityImageGenError("World not found", 404, "WORLD_NOT_FOUND");
  }

  // Validate the slice we actually read instead of casting raw JSON. A
  // malformed pack (eg. partial generation, manual edit gone wrong) used
  // to hit string ops in buildPrompt and surface as a 500. Now invalid
  // shape → 404 ENTITY_NOT_FOUND with a precise message, which is the
  // closest semantic match (we can't render the entity for image-gen).
  const compiledParsed = CompiledPackShapeSchema.safeParse(JSON.parse(compiledJson));
  if (!compiledParsed.success) {
    throw new EntityImageGenError("World pack data is malformed", 500, "WORLD_MALFORMED");
  }
  const compiled = compiledParsed.data;

  const rawBucket = compiled[entityType];
  const rawEntity =
    rawBucket && typeof rawBucket === "object"
      ? (rawBucket as Record<string, unknown>)[entityId]
      : undefined;
  const entityParsed = EntityForPromptSchema.safeParse(rawEntity);
  if (!entityParsed.success) {
    throw new EntityImageGenError(
      `Entity '${entityId}' not found in ${entityType}`,
      404,
      "ENTITY_NOT_FOUND"
    );
  }
  const entity = entityParsed.data;

  const prompt = buildPrompt(compiled.meta?.aesthetic?.visualStyle, entity, config);

  // Call pixelgen with a hard timeout — generation is fast (lightning
  // mode, 4 steps) but pixelgen restarts can leave the connection
  // hanging. 30s default is generous; per-request override available.
  // Both transport failures (fetch rejects: network, DNS, abort) and
  // protocol failures (non-OK response) get mapped to a 502 so the
  // caller surfaces a single "upstream image service unavailable" path.
  //
  // The provider is resolved before the request's try on purpose: "nothing
  // is configured" is its own answer (503, actionable in Settings), not an
  // upstream failure to be folded into PIXELGEN_FAILED.
  const igCfg = getRuntimeImageGenConfig();
  if (!igCfg.pixelgenUrl) {
    throw new EntityImageGenError(
      "No image service is configured — set one in Settings → Image Gen",
      503,
      "IMAGE_GEN_UNAVAILABLE"
    );
  }
  const pixelgenUrl = igCfg.pixelgenUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${pixelgenUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        negative_prompt: DEFAULT_NEGATIVE_PROMPT,
        width: config.width,
        height: config.height,
        steps: igCfg.steps,
        cfg_scale: igCfg.cfgScale,
        quality: igCfg.quality,
        pixel_cleanup: igCfg.pixelCleanup,
        upscale_factor: igCfg.upscaleFactor,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    // Log the raw error for ops; surface a generic "image service
    // unavailable" message to the client so we don't leak network
    // details, internal hostnames, or upstream stack traces.
    console.error("[entity-image-gen] pixelgen request failed:", err);
    throw new EntityImageGenError("Image service is currently unavailable", 502, "PIXELGEN_FAILED");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    // Same hardening: log the raw upstream body for diagnosis, return
    // only the HTTP status to the client.
    const text = await response.text().catch(() => "");
    console.error(
      `[entity-image-gen] pixelgen returned ${response.status}:`,
      text || "<empty body>"
    );
    throw new EntityImageGenError(
      `Image service returned an error (HTTP ${response.status})`,
      502,
      "PIXELGEN_FAILED"
    );
  }

  const seed = parseInt(response.headers.get("X-Seed") || "0", 10);
  const imageBuffer = Buffer.from(await response.arrayBuffer());
  const mediaId = randomUUID();
  const singular = singularOf(entityType);
  // Filename includes the role so the same entity can carry multiple
  // role-tagged images later (eg. portrait + token for an NPC) without
  // overwriting. Truncate the entity-id slice so even very long ids
  // produce a sensible filename length.
  // Sanitize entityId before stitching into the filename. Server flows
  // produce slug or UUID ids that are already safe, but a malformed
  // pack JSON (or a future code path that loosens the id constraint)
  // could carry path-traversal characters. This keeps WorldMediaManager
  // from writing under an unintended path.
  const safeEntityId = sanitizeForFilename(entityId);
  const filename = `${singular}_${safeEntityId}_${config.role}_${seed}.png`;

  const entry = {
    id: mediaId,
    filename,
    mimeType: "image/png",
    // singularOf() returns the bare singular noun for any of the 10
    // entity types; the media manifest only allows the 6 image-bearing
    // singulars. We've already gated on isImageGeneratableType above,
    // so this cast is safe — every key in ENTITY_IMAGE_CONFIG
    // singularizes to a valid ImageEntityType.
    entityType: singular as "archetype" | "npc" | "monster" | "location" | "item" | "faction",
    entityId,
    role: config.role,
    sizeBytes: imageBuffer.length,
    createdAt: new Date().toISOString(),
  };

  if (pending) {
    // Pending path: persist as a preview, leave the canonical alone.
    // The modal flow uses this so the user can compare before/after
    // and either promote (commit) or discard (revert).
    await worldMedia.saveAsPending(worldId, entry, imageBuffer);
  } else {
    // Atomic save+sweep under WorldMediaManager's per-pack manifest lock.
    // Replaces the prior list/save/delete sequence which could leave
    // duplicate same-role entries under concurrent regen requests
    // (CodeRabbit feedback on #278, follow-up audit task).
    await worldMedia.replaceByRole(worldId, entry, imageBuffer);
  }

  return {
    imageUrl: `/api/media/world/${worldId}/${filename}`,
    seed,
    prompt,
    role: config.role,
    mediaId,
    pending,
  };
}

// ─── prompt building ───────────────────────────────────────────────────────

interface EntityRecord {
  name?: string;
  description?: string;
  visualDescription?: string;
}

/**
 * Build the pixelgen prompt for an entity. Style prefix comes from the
 * world's aesthetic.visualStyle; the entity contributes its name and
 * the first sentence of its visualDescription (preferred) or description.
 * The role-specific suffix from ENTITY_IMAGE_CONFIG nails the composition.
 */
export function buildPrompt(
  worldVisualStyle: string | undefined,
  entity: EntityRecord,
  config: EntityImageConfig
): string {
  const stylePrefix = worldVisualStyle ? `${BASE_STYLE}, ${worldVisualStyle}` : BASE_STYLE;
  const appearance = entity.visualDescription || entity.description || "";
  const firstSentence = appearance.split(/[.!?]/)[0].trim();
  const subjectLabel = describeSubject(config.role, entity.name ?? "subject");

  return [
    `${stylePrefix} ${roleNoun(config.role)}`,
    subjectLabel,
    firstSentence,
    config.promptSuffix,
  ]
    .filter(Boolean)
    .join(", ");
}

function roleNoun(role: EntityImageConfig["role"]): string {
  switch (role) {
    case "portrait":
      return "portrait";
    case "scene":
      return "scene";
    case "icon":
      return "icon";
    case "banner":
      return "banner";
  }
}

function describeSubject(role: EntityImageConfig["role"], name: string): string {
  switch (role) {
    case "portrait":
      return `portrait of ${name}`;
    case "scene":
      return `scene of ${name}`;
    case "icon":
      return `icon of ${name}`;
    case "banner":
      return `banner for ${name}`;
  }
}

// ─── upload path ──────────────────────────────────────────────────────────

/**
 * Image MIME types accepted by the upload endpoint. Limited to the
 * common web-safe formats — sniffed by the browser and re-checked
 * server-side. SVG deliberately excluded (XSS surface).
 */
export const ALLOWED_UPLOAD_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

const MIME_TO_EXTENSION: Record<(typeof ALLOWED_UPLOAD_MIME_TYPES)[number], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * Hard cap on uploaded file size. Keeps a single bad/huge file from
 * filling the world-media volume; well above what a typical entity
 * portrait or banner needs (most generated PNGs land under 1MB).
 */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export interface UploadEntityImageInput {
  worldId: string;
  entityType: EntityType;
  entityId: string;
  /** Raw file bytes from the multipart upload. */
  imageBuffer: Buffer;
  /** MIME type as reported by the upload — must be in ALLOWED_UPLOAD_MIME_TYPES. */
  mimeType: string;
  db: Database;
  worldMedia: WorldMediaManager;
  /**
   * If true, persist the upload as a PENDING preview rather than
   * replacing the canonical image. See GenerateEntityImageInput.pending
   * for the same-tuple semantics.
   */
  pending?: boolean;
}

export interface UploadEntityImageResult {
  imageUrl: string;
  role: EntityImageConfig["role"];
  sizeBytes: number;
  mediaId: string;
  pending: boolean;
}

/**
 * Persist an uploaded image as the canonical role image for an entity.
 * Mirrors the generate path's save+sweep: same role replacement, same
 * filename pattern (with a UUID slice instead of pixelgen seed), same
 * world-pack validation. Returns INVALID_UPLOAD on bad mime/size/empty
 * payload so the route can map directly to a 400.
 */
export async function uploadEntityImage(
  input: UploadEntityImageInput
): Promise<UploadEntityImageResult> {
  const {
    worldId,
    entityType,
    entityId,
    imageBuffer,
    mimeType,
    db,
    worldMedia,
    pending = false,
  } = input;

  const config = ENTITY_IMAGE_CONFIG[entityType];
  if (!config) {
    throw new EntityImageGenError(
      `Image upload is not supported for entity type '${entityType}'`,
      400,
      "UNSUPPORTED_TYPE"
    );
  }

  if (!ALLOWED_UPLOAD_MIME_TYPES.includes(mimeType as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number])) {
    throw new EntityImageGenError(
      `Unsupported image type. Allowed: ${ALLOWED_UPLOAD_MIME_TYPES.join(", ")}`,
      400,
      "INVALID_UPLOAD"
    );
  }

  if (imageBuffer.length === 0) {
    throw new EntityImageGenError("Uploaded file is empty", 400, "INVALID_UPLOAD");
  }

  if (imageBuffer.length > MAX_UPLOAD_BYTES) {
    throw new EntityImageGenError(
      `Uploaded file exceeds ${MAX_UPLOAD_BYTES} bytes`,
      400,
      "INVALID_UPLOAD"
    );
  }

  // Same world-existence + entity-existence gates the generate path uses
  // — uploads land under the same per-entity manifest entries so the
  // entity must actually exist before we accept the bytes.
  const compiledJson = getWorldCompiled(db, worldId);
  if (!compiledJson) {
    throw new EntityImageGenError("World not found", 404, "WORLD_NOT_FOUND");
  }

  const compiledParsed = CompiledPackShapeSchema.safeParse(JSON.parse(compiledJson));
  if (!compiledParsed.success) {
    throw new EntityImageGenError("World pack data is malformed", 500, "WORLD_MALFORMED");
  }
  const compiled = compiledParsed.data;

  const rawBucket = compiled[entityType];
  const rawEntity =
    rawBucket && typeof rawBucket === "object"
      ? (rawBucket as Record<string, unknown>)[entityId]
      : undefined;
  if (!EntityForPromptSchema.safeParse(rawEntity).success) {
    throw new EntityImageGenError(
      `Entity '${entityId}' not found in ${entityType}`,
      404,
      "ENTITY_NOT_FOUND"
    );
  }

  const mediaId = randomUUID();
  const singular = singularOf(entityType);
  const safeEntityId = sanitizeForFilename(entityId);
  const ext = MIME_TO_EXTENSION[mimeType as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number]];
  // Filename uses a UUID slice in the seed slot. The generate path uses
  // pixelgen's deterministic seed; uploads have no equivalent so a UUID
  // gives us collision-free filenames without leaking timing info.
  const uniq = mediaId.slice(0, 8);
  const filename = `${singular}_${safeEntityId}_${config.role}_${uniq}.${ext}`;

  const entry = {
    id: mediaId,
    filename,
    mimeType,
    entityType: singular as "archetype" | "npc" | "monster" | "location" | "item" | "faction",
    entityId,
    role: config.role,
    sizeBytes: imageBuffer.length,
    createdAt: new Date().toISOString(),
  };

  if (pending) {
    await worldMedia.saveAsPending(worldId, entry, imageBuffer);
  } else {
    // Atomic save+sweep — see generateEntityImage() for the rationale.
    await worldMedia.replaceByRole(worldId, entry, imageBuffer);
  }

  return {
    imageUrl: `/api/media/world/${worldId}/${filename}`,
    role: config.role,
    sizeBytes: imageBuffer.length,
    mediaId,
    pending,
  };
}
