"use client";

/**
 * useEntitySchema — fetch the JSON Schema for an entity type.
 *
 * Reads from `/api/worlds/[worldId]/schema/[entityType]?v=N` (the route
 * shipped in #286). Schemas are precomputed at module load and served
 * with `Cache-Control: public, max-age=3600, immutable` so per-mount
 * fetches are cheap; we still cache locally per-(worldId, entityType)
 * to avoid waterfalls across components. The `?v=`
 * (`SCHEMA_RESPONSE_VERSION`) is what makes `immutable` safe — see that
 * constant.
 *
 * The route returns:
 *   { entityType, schema: <JSON Schema, inlined object with top-level
 *     properties/required> }
 *
 * The schema route runs the Zod schema through the `@mythxengine/tools`
 * adapter, which inlines every definition (`$refStrategy: "none"`), so
 * the object carries `properties`/`required` at the top level. We read
 * them directly to give consumers the flat `{ properties, required }`
 * shape — what the EntityEditor needs to drive type-aware widgets and
 * required-field markers.
 */

import { useEffect, useRef, useState } from "react";
import { z } from "zod";

/**
 * Minimal JSON Schema (draft 2020-12) shape we read off a property
 * entry. The actual JSON Schema spec is much larger; we surface the bits
 * the EntityEditor consumes (enum dropdowns, range inputs, type-aware
 * widgets, validation hints).
 */
export interface FieldSchema {
  type?: string | string[];
  enum?: unknown[];
  description?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  format?: string;
  /** True when the field appears in the parent schema's `required` list. */
  required?: boolean;
  /** Inner schema for arrays — used to detect array-of-string vs array-of-object. */
  items?: FieldSchema;
}

export interface EntitySchema {
  /** Field key → schema descriptor. Empty when the schema didn't resolve. */
  properties: Record<string, FieldSchema>;
  /** Field keys that are required at the top level. */
  required: string[];
}

const EMPTY_SCHEMA: EntitySchema = { properties: {}, required: [] };

/**
 * Cache-busting version for the schema endpoint's response shape. It
 * rides on the fetch URL as `?v=`, and the route serves `immutable`
 * `Cache-Control`, so a browser or CDN entry cached under an older
 * version can never answer a request for the current shape — changing
 * the number changes the URL. The route ignores the param.
 *
 * Bump this whenever the response shape changes (it last went 1 → 2 when
 * the route stopped emitting the `{ $ref, definitions }` wrapper and
 * started inlining `properties`/`required` at the top level).
 */
export const SCHEMA_RESPONSE_VERSION = 2;

// Zod schema for the API boundary so a malformed payload from the
// schema endpoint surfaces as a clear error instead of silently
// propagating into UI widget choices. We accept loose inner shape
// (`passthrough`) because JSON Schema itself is open-ended; the
// fields we explicitly read are the ones we constrain.
//
// Recursive via z.lazy() — `items` carries the same FieldSchema
// shape (array-of-array, array-of-object descriptors), so the
// validator must descend into it rather than passing it through
// unchecked.
const FieldSchemaShape: z.ZodType<FieldSchema> = z.lazy(() =>
  z
    .object({
      type: z.union([z.string(), z.array(z.string())]).optional(),
      enum: z.array(z.unknown()).optional(),
      description: z.string().optional(),
      minimum: z.number().optional(),
      maximum: z.number().optional(),
      minLength: z.number().optional(),
      maxLength: z.number().optional(),
      format: z.string().optional(),
      // Note: `required: boolean` on FieldSchema (the TS interface) is a
      // post-processed marker that flattenSchema sets after the fetch,
      // *not* a wire field. JSON Schema's `required` keyword is
      // `string[]` and lives on the parent object schema (validated as
      // `required: z.array(z.string()).optional()` below). Including
      // `required: z.boolean()` here would reject valid nested JSON
      // Schemas whose inner property descriptors are full object schemas
      // carrying their own `required: string[]` arrays (passthrough
      // accepts the array since we don't constrain it).
      items: FieldSchemaShape.optional(),
    })
    .passthrough()
);

const SchemaResponseSchema = z
  .object({
    entityType: z.string().optional(),
    // `schema` is required — the route always returns it. Marking it
    // optional would let a malformed payload silently fall back to
    // EMPTY_SCHEMA in flattenSchema instead of throwing here, which
    // defeats the whole point of validating at this boundary.
    schema: z
      .object({
        type: z.string().optional(),
        // Use the two-arg z.record(keySchema, valueSchema) form for
        // forward-compat with Zod v4 (the v3 single-arg shorthand is
        // being removed). Behavior is identical under v3.
        properties: z.record(z.string(), FieldSchemaShape).optional(),
        required: z.array(z.string()).optional(),
      })
      .passthrough(),
  })
  .passthrough();

type SchemaResponse = z.infer<typeof SchemaResponseSchema>;

export interface UseEntitySchemaResult {
  schema: EntitySchema;
  loading: boolean;
  error: string | null;
}

// Module-level cache shared across all hook instances. Keyed by
// `${worldId}|${entityType}` — schemas are uniform per type across
// packs (the route ignores worldId), but caching by both keys keeps
// the API stable in case that ever changes.
const cache = new Map<string, EntitySchema>();
const inflight = new Map<string, Promise<EntitySchema>>();

function flattenSchema(payload: SchemaResponse): EntitySchema {
  const root = payload.schema;
  if (!root) return EMPTY_SCHEMA;

  // The schema route runs the Zod schema through the `@mythxengine/tools`
  // adapter, which inlines every definition (`$refStrategy: "none"`), so
  // the object carries its `properties`/`required` at the top level. Read
  // them directly — there's no `$ref`/`definitions` wrapper to deref.
  const requiredSet = new Set(root.required ?? []);
  const properties: Record<string, FieldSchema> = {};
  for (const [key, value] of Object.entries(root.properties ?? {})) {
    properties[key] = { ...value, required: requiredSet.has(key) };
  }
  return { properties, required: root.required ?? [] };
}

export function useEntitySchema(
  worldId: string | null,
  entityType: string | null
): UseEntitySchemaResult {
  const [schema, setSchema] = useState<EntitySchema>(EMPTY_SCHEMA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Token lets us drop late responses if inputs change mid-flight, so
  // a slow schema fetch for a prior (worldId, entityType) pair can't
  // overwrite the current pair.
  const requestToken = useRef(0);

  useEffect(() => {
    // Bump the token first so any in-flight response from a prior
    // (worldId, entityType) pair gets dropped on arrival — covers
    // both the null-input early return and the cache-hit early return,
    // not just the fetch path.
    const token = ++requestToken.current;

    if (!worldId || !entityType) {
      setSchema(EMPTY_SCHEMA);
      setLoading(false);
      setError(null);
      return;
    }

    const key = `${worldId}|${entityType}`;
    const cached = cache.get(key);
    if (cached) {
      setSchema(cached);
      setLoading(false);
      setError(null);
      return;
    }

    // Reset to EMPTY_SCHEMA before the fetch — without this, when
    // (worldId, entityType) changes to an uncached pair, the hook
    // would keep exposing the PREVIOUS key's schema until the new
    // request finishes. EntityEditor uses that metadata for widget
    // choice / required markers / descriptions, so a stale schema
    // could render the wrong entity type's fields during the load.
    setSchema(EMPTY_SCHEMA);
    setLoading(true);
    setError(null);

    // Coalesce parallel fetches for the same key: if one is already
    // in flight, attach to it rather than firing a duplicate request.
    let promise = inflight.get(key);
    if (!promise) {
      promise = fetch(
        `/api/worlds/${encodeURIComponent(worldId)}/schema/${encodeURIComponent(entityType)}?v=${SCHEMA_RESPONSE_VERSION}`
      )
        .then(async (res) => {
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error ?? `Failed to load schema (${res.status})`);
          }
          // Validate the API boundary with Zod rather than a bare
          // type assertion — keeps the rest of the hook honest if
          // the route ever returns a malformed payload.
          const raw = await res.json();
          const parsed = SchemaResponseSchema.safeParse(raw);
          if (!parsed.success) {
            throw new Error(
              `Schema endpoint returned an invalid shape: ${parsed.error.issues[0]?.message ?? "unknown"}`
            );
          }
          return parsed.data;
        })
        .then((payload) => {
          const flat = flattenSchema(payload);
          cache.set(key, flat);
          inflight.delete(key);
          return flat;
        })
        .catch((err: unknown) => {
          inflight.delete(key);
          throw err;
        });
      inflight.set(key, promise);
    }

    promise
      .then((flat) => {
        if (token !== requestToken.current) return;
        setSchema(flat);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (token !== requestToken.current) return;
        setSchema(EMPTY_SCHEMA);
        setError(err instanceof Error ? err.message : "Failed to load schema");
        setLoading(false);
      });
  }, [worldId, entityType]);

  return { schema, loading, error };
}

/**
 * Test-only helper to clear the module-level cache. Production code
 * shouldn't need this — schemas are immutable per deploy.
 */
export function __clearEntitySchemaCache(): void {
  cache.clear();
  inflight.clear();
}
