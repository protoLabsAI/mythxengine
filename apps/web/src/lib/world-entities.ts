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
  WorldRulesConfigSchema,
  checkEntityAbilities,
  type AbilityBearingKind,
  type AbilityBearingEntity,
  type ImageRole,
} from "@mythxengine/worlds";
import { resolveAbilities } from "@mythxengine/types";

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

const ABILITY_BEARING: ReadonlySet<EntityType> = new Set<AbilityBearingKind>([
  "archetypes",
  "items",
  "monsters",
  "encounters",
  "npcs",
  "situations",
]);

/**
 * @param worldRules - The world's `rules` block (from its compiled pack).
 *   Ability ids and score ranges are checked against the abilities it
 *   defines (the default STR/AGI/WIT/CON when absent).
 */
export function validateEntity(
  type: EntityType,
  entity: unknown,
  worldRules?: unknown
): EntityValidationResult {
  const schema = ENTITY_SCHEMAS[type];
  const result = schema.safeParse(entity);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((i: z.ZodIssue) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    };
  }
  if (!ABILITY_BEARING.has(type)) return { ok: true, issues: [] };

  const rules = WorldRulesConfigSchema.optional().safeParse(worldRules);
  if (!rules.success) {
    return { ok: false, issues: [{ path: "rules", message: "The world's rules are invalid" }] };
  }
  // result.data was parsed by ENTITY_SCHEMAS[type], so it is that kind's entity.
  const target = { kind: type, entity: result.data } as AbilityBearingEntity;
  const issues = checkEntityAbilities(target, resolveAbilities(rules.data?.abilities)).map(
    (issue) => ({ path: issue.path.join("."), message: issue.message })
  );
  return { ok: issues.length === 0, issues };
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
  return (
    input
      .toLowerCase()
      .normalize("NFKD")
      // Strip ALL Unicode combining marks (Mark category), not just the
      // Latin/Greek block U+0300-036F. NFKD-decomposes anything from
      // Hebrew niqqud to Devanagari diacritics into base + marks; the
      // Unicode-aware property class catches them all in one pass.
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64)
  );
}

/**
 * A single inbound reference to an entity. `paths` are dot/bracket
 * notation locations within the referencing entity where the target id
 * appears (e.g. `actors[0].entityId`, `locations.primary[2]`). One ref
 * entry per (refType, refId) pair, with all matching paths collected.
 */
export interface EntityReference {
  refType: EntityType;
  refId: string;
  paths: string[];
}

/**
 * Scan a compiled world pack and return every entity that references
 * `targetId` by string-equality. Skips the entity-with-id-equal-to-target
 * inside its own type bucket so a self-reference doesn't show up.
 *
 * Why string-equality and not a schema-aware walker:
 *   - Entity ids are slugs ("captain-ravens") or UUIDs — both distinctive
 *     enough that false positives in prose fields are a non-issue. A
 *     description saying "Captain Ravens" doesn't match the slug.
 *   - The schema has dozens of reference fields across 10 entity types
 *     (actors[].entityId, locations.primary, outgoingLeads[].targetSituationId,
 *     keyMembers, territory, npcs, encounters, ...). Hard-coding them is
 *     brittle; new fields silently slip past.
 *   - Cost is O(N) bytes of compiled JSON. Sub-millisecond for any pack
 *     in the foreseeable size range.
 *
 * Used by the DELETE route to refuse drops that would orphan references
 * (unless `?force=true`), and by the UI to render clickable cross-entity
 * links (future task).
 */
export function findReferencesTo(
  compiled: Record<string, unknown>,
  targetId: string
): EntityReference[] {
  if (!targetId) return [];
  const results: EntityReference[] = [];

  for (const type of ENTITY_TYPES) {
    const bucket = compiled[type];
    if (!bucket || typeof bucket !== "object" || Array.isArray(bucket)) continue;

    for (const [refId, entity] of Object.entries(bucket as Record<string, unknown>)) {
      // Skip self — an NPC referencing its own id (eg. via `keyMembers`
      // copied wholesale) would be a data bug, but it's not a "this
      // entity prevents deletion" reference.
      if (refId === targetId) continue;

      const paths = collectMatchingPaths(entity, targetId, "");
      if (paths.length > 0) {
        results.push({ refType: type, refId, paths });
      }
    }
  }

  return results;
}

/**
 * Recursive walk that collects every dot/bracket path inside `value`
 * where a string equals `target`. Pure data walk — no schema knowledge.
 */
function collectMatchingPaths(value: unknown, target: string, prefix: string): string[] {
  if (typeof value === "string") {
    return value === target ? [prefix] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((v, i) => collectMatchingPaths(v, target, `${prefix}[${i}]`));
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) =>
      collectMatchingPaths(v, target, prefix ? `${prefix}.${k}` : k)
    );
  }
  return [];
}
