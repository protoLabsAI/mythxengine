import { z } from "zod";

const ImageDimensionsSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

/** Provider facts captured at generation time, not inferred during reload. */
export const ImageGenerationProvenanceSchema = z.object({
  provider: z.enum(["pixelgen", "images-api"]),
  model: z.string().nullable(),
  prompt: z.string(),
  requestedSeed: z.number().int().nullable(),
  seed: z.number().int().nullable(),
  requestedDimensions: ImageDimensionsSchema,
  outputDimensions: ImageDimensionsSchema,
  /** Only controls the selected provider protocol actually accepted. */
  controls: z.object({
    negativePrompt: z.string().optional(),
    steps: z.number().int().positive().optional(),
    cfgScale: z.number().nonnegative().optional(),
    pixelCleanup: z.boolean().optional(),
    reducePalette: z.boolean().optional(),
    maxColors: z.number().int().positive().optional(),
    pixelUpscale: z.number().int().positive().optional(),
    pixelScale: z.number().int().positive().optional(),
    strength: z.number().min(0).max(1).optional(),
  }),
  /** Optional facts reported by the provider after processing. */
  providerMetadata: z
    .object({
      nativeDimensions: ImageDimensionsSchema.optional(),
      paletteColors: z.number().int().nonnegative().optional(),
      cleanupTimeMs: z.number().nonnegative().optional(),
      generationTimeMs: z.number().nonnegative().optional(),
      providerCreatedAt: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

export type ImageGenerationProvenance = z.infer<typeof ImageGenerationProvenanceSchema>;

/**
 * Media manifest entry schema
 * Stored in sessions/<id>/media/manifest.json
 */
export const MediaEntrySchema = z.object({
  /** Unique media ID */
  id: z.string(),

  /** Immutable asset filename within media/. Retained after selection is removed. */
  filename: z.string(),

  /** MIME type */
  mimeType: z.string(),

  /** Entity type this media is associated with */
  entityType: z
    .enum(["character", "archetype", "npc", "monster", "item", "location", "scene", "faction"])
    .optional(),

  /** Entity ID this media is associated with */
  entityId: z.string().optional(),

  /** Role of the media (e.g., portrait, scene illustration) */
  role: z.string().optional(),

  /** File size in bytes */
  sizeBytes: z.number().int().nonnegative().optional(),

  /** Dimensions decoded from the persisted image bytes. */
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),

  /** Reproducibility and provider facts for generated media. */
  generation: ImageGenerationProvenanceSchema.optional(),

  /** ISO timestamp */
  createdAt: z.string(),

  /**
   * Pending preview marker. When true, this entry is a staged
   * candidate that the user has generated/uploaded but not yet
   * approved. Excluded from `listByEntity` by default (callers
   * opt in via `includePending: true`) so the canonical
   * (entityType, entityId, role) tuple is unaffected by previews.
   *
   * Only one pending entry is allowed per (entityType, entityId,
   * role) tuple — calling `saveAsPending` again replaces the
   * prior pending. Promoting via `promotePending` collapses the
   * pending entry into the canonical via the same atomic
   * `replaceByRole` path live writes use.
   */
  pending: z.boolean().optional(),
});

export type MediaEntry = z.infer<typeof MediaEntrySchema>;

/**
 * Media manifest schema (the full manifest.json file)
 */
export const MediaManifestSchema = z.object({
  entries: z.array(MediaEntrySchema),
});

export type MediaManifest = z.infer<typeof MediaManifestSchema>;
