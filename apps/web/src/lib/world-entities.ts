/**
 * World entity registry — single source of truth for the 10 entity types
 * that the world-browser CRUD surface manages.
 *
 * Holds the plural↔singular mapping, the Zod schema for each type, and the
 * image-role mapping used by hydration. All 3 entity API routes
 * (`/entities`, `/entities/[entityId]`, `/entities/create`) read from here
 * so the type list, validation, and media wiring can never drift apart.
 */

import { z, type ZodType } from "zod";
import {
  WorldArchetypeSchema,
  WorldLocationSchema,
  WorldNPCSchema,
  WorldMonsterSchema,
  WorldItemSchema,
  WorldEncounterSchema,
  WorldConditionSchema,
  WorldFactionSchema,
  WorldSituationSchema,
  WorldArcSchema,
  type ImageRole,
} from "@mythxengine/worlds";

export const ENTITY_TYPES = [
  "archetypes",
  "locations",
  "npcs",
  "monsters",
  "items",
  "encounters",
  "conditions",
  "factions",
  "situations",
  "arcs",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export function isEntityType(value: unknown): value is EntityType {
  return typeof value === "string" && (ENTITY_TYPES as readonly string[]).includes(value);
}

/**
 * Singular form WorldMediaManager stores in its manifest. Every plural in
 * our list is `<singular>s` so the rule is mechanical — but encoding it
 * here means a future irregular plural ("octopi"?) gets a single edit point.
 */
const SINGULAR_OVERRIDES: Partial<Record<EntityType, string>> = {};

export function singularOf(type: EntityType): string {
  return SINGULAR_OVERRIDES[type] ?? type.replace(/s$/, "");
}

/**
 * Per-type Zod schemas, keyed by the plural API name. The schemas come
 * from `@mythxengine/worlds` — the same definitions the generation pipeline
 * and runtime tools already validate against, so the CRUD routes share one
 * source of truth with the rest of the system.
 */
export const ENTITY_SCHEMAS = {
  archetypes: WorldArchetypeSchema,
  locations: WorldLocationSchema,
  npcs: WorldNPCSchema,
  monsters: WorldMonsterSchema,
  items: WorldItemSchema,
  encounters: WorldEncounterSchema,
  conditions: WorldConditionSchema,
  factions: WorldFactionSchema,
  situations: WorldSituationSchema,
  arcs: WorldArcSchema,
} as const satisfies Record<EntityType, ZodType>;

/**
 * Default image role per entity type — what a generic image attached to an
 * entity-of-this-type should be tagged as when no explicit role is given.
 * Encounters/conditions/situations/arcs don't have canonical art so we
 * return `undefined` and the hydration loop skips them.
 */
const DEFAULT_IMAGE_ROLE: Partial<Record<EntityType, ImageRole>> = {
  archetypes: "portrait",
  locations: "scene",
  npcs: "portrait",
  monsters: "portrait",
  items: "icon",
  factions: "banner",
};

export function defaultImageRoleFor(type: EntityType): ImageRole | undefined {
  return DEFAULT_IMAGE_ROLE[type];
}

/**
 * Canonical 400 payload for an unknown/missing `type=` query param.
 * Centralized so the three routes return identical error shapes.
 */
export function invalidTypeError(received: unknown) {
  return {
    error: `Invalid or missing type. Must be one of: ${ENTITY_TYPES.join(", ")}`,
    received: typeof received === "string" ? received : null,
  };
}

/**
 * Validate a fully-formed entity (post-merge) against its schema. Returns
 * the validated object on success or a list of `{ path, message }` issues
 * on failure. Used by PATCH/POST to guarantee writes never persist data
 * that violates the canonical entity shape.
 */
export interface EntityValidationIssue {
  path: string;
  message: string;
}

export interface EntityValidationResult {
  ok: boolean;
  issues: EntityValidationIssue[];
}

export function validateEntity(type: EntityType, entity: unknown): EntityValidationResult {
  const schema = ENTITY_SCHEMAS[type];
  const result = schema.safeParse(entity);
  if (result.success) return { ok: true, issues: [] };
  return {
    ok: false,
    issues: result.error.issues.map((i: z.ZodIssue) => ({
      path: i.path.join("."),
      message: i.message,
    })),
  };
}

/**
 * Slugify a name into a stable, readable id. Falls back to a UUID slice
 * when the input has no usable alphanumeric content (eg. only emoji).
 *
 * Examples:
 *   "Captain Ravens" → "captain-ravens"
 *   "The 7th Door"   → "the-7th-door"
 *   "  ★★★  "       → "" → caller falls back to UUID
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining marks
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}
