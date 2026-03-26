import { z } from "zod";

/**
 * Media manifest entry schema
 * Stored in sessions/<id>/media/manifest.json
 */
export const MediaEntrySchema = z.object({
  /** Unique media ID */
  id: z.string(),

  /** Filename on disk (within the media/ directory) */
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
  sizeBytes: z.number().optional(),

  /** ISO timestamp */
  createdAt: z.string(),
});

export type MediaEntry = z.infer<typeof MediaEntrySchema>;

/**
 * Media manifest schema (the full manifest.json file)
 */
export const MediaManifestSchema = z.object({
  entries: z.array(MediaEntrySchema),
});

export type MediaManifest = z.infer<typeof MediaManifestSchema>;
