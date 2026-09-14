import { ImageRefSchema, ImageRoleSchema, type ImageRef, type ImageRole } from "./schema/world.js";

// Older bundled packs predate required accessibility metadata. Runtime reads
// must keep their valid URLs visible while supplying a safe alt fallback.
const BundledImageRefSchema = ImageRefSchema.extend({
  alt: ImageRefSchema.shape.alt.optional(),
});

/** Role preference is shared by runtime scenes, editor pages, and setup. */
export const IMAGE_ROLE_FALLBACKS: Record<ImageRole, readonly ImageRole[]> = {
  portrait: ["portrait"],
  fullBody: ["fullBody"],
  icon: ["icon", "portrait"],
  banner: ["banner"],
  scene: ["scene", "banner", "portrait"],
  token: ["token"],
};

export interface WorldImageCandidate {
  id: string;
  filename: string;
  role?: string;
  pending?: boolean;
}

type Sources = {
  /** Compiled image references, including legacy URL-only entries. */
  images?: unknown;
  /** Alt text for accepted manifest assets, which have no alt metadata. */
  alt?: string;
} & (
  | { worldId: string; media: readonly WorldImageCandidate[] }
  | { worldId?: undefined; media?: undefined }
);

export interface ResolvedWorldImage {
  image: ImageRef & { url: string };
  role: ImageRole;
  source: "accepted" | "bundled";
}

/**
 * For each preferred role, the latest accepted manifest entry outranks the
 * bundled reference. Only then consider the next fallback role. Preview reads
 * are deliberately separate (WorldMediaManager.getPending/includePending).
 * Manifest order is commit order; provider timestamps do not establish priority.
 */
export function resolveWorldImage(
  input: Sources & { role: ImageRole; fallback?: boolean }
): ResolvedWorldImage | undefined {
  const roles = input.fallback === false ? [input.role] : IMAGE_ROLE_FALLBACKS[input.role];
  for (const role of roles) {
    const media = input.media ?? [];
    for (let i = media.length - 1; i >= 0; i--) {
      const entry = media[i];
      if (entry.pending === true || entry.role !== role) continue;
      return {
        image: {
          url: `/api/media/world/${input.worldId}/${entry.filename}`,
          alt: input.alt ?? "",
          mediaId: entry.id,
        },
        role,
        source: "accepted",
      };
    }
    if (input.images && typeof input.images === "object") {
      const image = BundledImageRefSchema.safeParse(Reflect.get(input.images, role));
      if (image.success && image.data.url) {
        return {
          image: { ...image.data, url: image.data.url, alt: image.data.alt ?? input.alt ?? "" },
          role,
          source: "bundled",
        };
      }
    }
  }
  return undefined;
}

/** Hydrate each explicit role without copying fallback images into other roles. */
export function resolveWorldImages(input: Sources): Partial<Record<ImageRole, ImageRef>> {
  const images: Partial<Record<ImageRole, ImageRef>> = {};
  for (const role of ImageRoleSchema.options) {
    const resolved = resolveWorldImage({ ...input, role, fallback: false });
    if (resolved) images[role] = resolved.image;
  }
  return images;
}
