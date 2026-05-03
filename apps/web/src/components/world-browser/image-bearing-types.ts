import type { EntityType } from "@/lib/world-entities";

/**
 * Entity types that have a canonical image role. Mirror of the
 * server-side ENTITY_IMAGE_CONFIG keys — kept as a UI-side const so
 * components can gate "Image" affordances without a roundtrip on
 * every render. If this list and the server config drift, the server
 * still rejects with a 400 + curated `supported` list and the modal
 * surfaces the error to the user, so this is a defensive UX
 * fallback rather than a strict contract.
 */
const IMAGE_BEARING_TYPES = new Set<EntityType>([
  "archetypes",
  "npcs",
  "monsters",
  "locations",
  "items",
  "factions",
]);

export function isImageBearingType(type: EntityType): boolean {
  return IMAGE_BEARING_TYPES.has(type);
}
