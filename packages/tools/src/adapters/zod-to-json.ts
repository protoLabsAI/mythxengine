/**
 * Zod to JSON Schema Conversion
 *
 * Converts Zod schemas to JSON Schema format for MCP compatibility.
 * Uses zod 4's native `z.toJSONSchema`, which emits draft 2020-12
 * directly (e.g. `prefixItems` for tuples) and inlines non-recursive
 * schemas, so no post-processing is needed to produce MCP tool inputs
 * with top-level `type`/`properties`/`required`.
 *
 * These are *input* schemas: they describe what a caller provides, so
 * `io: "input"` keeps fields with a `.default()` optional (zod's default
 * "output" view would mark them required because the parsed value is
 * always present). This matches `getRequiredFields` below.
 *
 * The `"input"` view has one gap worth closing: unlike the `"output"`
 * view, it omits `additionalProperties: false` on plain `z.object`
 * nodes, so tool input schemas would silently accept unknown keys. We
 * restore strictness in a post-process pass (`lockDownObjectNodes`),
 * which only touches object nodes that already expose `properties` and
 * carry no explicit `additionalProperties` — so `.passthrough()`,
 * `.catchall()`, and `z.record()` (all of which emit their own
 * `additionalProperties`/no `properties`) are left exactly as zod wrote
 * them.
 */

import { z } from "zod";

/**
 * JSON Schema type for MCP tool input schemas
 */
export interface JsonSchema {
  type: string;
  properties?: Record<string, unknown>;
  required?: string[];
  description?: string;
  [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Keywords whose value is a MAP of property-name → schema node. Their
 * *values* are schemas to recurse into; the map itself is never a schema
 * node (a field literally named `properties`, or a `.default()` object,
 * must not be treated as one).
 */
const SCHEMA_MAP_KEYS = [
  "properties",
  "patternProperties",
  "dependentSchemas",
  "$defs",
  "definitions",
] as const;

/** Keywords whose value is an ARRAY of schema nodes. */
const SCHEMA_ARRAY_KEYS = ["prefixItems", "anyOf", "oneOf", "allOf"] as const;

/**
 * Keywords whose value is a single schema node (or, for
 * `additionalProperties`/`unevaluated*`, a boolean we simply skip — an
 * object is a subschema, a boolean is not).
 */
const SCHEMA_NODE_KEYS = [
  "not",
  "if",
  "then",
  "else",
  "contains",
  "propertyNames",
  "additionalProperties",
  "unevaluatedItems",
  "unevaluatedProperties",
] as const;

/**
 * Recursively set `additionalProperties: false` on every object schema
 * node that declares `properties` but no explicit `additionalProperties`.
 *
 * zod's `io: "input"` view drops this keyword on plain `z.object` schemas
 * (the `"output"` view keeps it), which would let MCP tool inputs accept
 * unknown keys. Nodes that set their own `additionalProperties`
 * (`.passthrough()` → `{}`, `.catchall()` → a subschema) or carry no
 * `properties` at all (`z.record()`) are left untouched.
 *
 * The walk is *structural*: it descends only into real JSON Schema
 * positions, so it never mistakes a `properties` map (or a `default`
 * value that happens to hold a `properties` key) for a schema node.
 * Data-only keywords — `default`, `const`, `enum`, `examples` — are left
 * exactly as zod wrote them.
 */
function lockDownObjectNodes(node: unknown): void {
  if (!isRecord(node)) return;

  if (isRecord(node.properties) && !("additionalProperties" in node)) {
    node.additionalProperties = false;
  }

  for (const key of SCHEMA_MAP_KEYS) {
    const map = node[key];
    if (isRecord(map)) {
      for (const value of Object.values(map)) lockDownObjectNodes(value);
    }
  }

  for (const key of SCHEMA_ARRAY_KEYS) {
    const arr = node[key];
    if (Array.isArray(arr)) {
      for (const item of arr) lockDownObjectNodes(item);
    }
  }

  for (const key of SCHEMA_NODE_KEYS) {
    lockDownObjectNodes(node[key]);
  }

  // `items` is a single schema (draft 2020-12) or an array of schemas
  // (the draft-07 tuple form).
  const items = node.items;
  if (Array.isArray(items)) {
    for (const item of items) lockDownObjectNodes(item);
  } else {
    lockDownObjectNodes(items);
  }
}

/**
 * Convert a Zod schema to JSON Schema format
 *
 * @param schema - The Zod schema to convert
 * @param options - Optional conversion options
 * @returns JSON Schema object suitable for MCP tool registration
 */
export function zodToJsonSchema(
  schema: z.ZodTypeAny,
  options?: {
    /** Remove $schema field from output */
    removeSchema?: boolean;
  }
): JsonSchema {
  const converted = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;

  // Restore `additionalProperties: false` that the "input" view drops.
  lockDownObjectNodes(converted);

  // Remove $schema if requested (MCP doesn't need it)
  if (options?.removeSchema !== false) {
    const { $schema: _$schema, ...rest } = converted;
    return rest as JsonSchema;
  }

  return converted as JsonSchema;
}

/**
 * Extract required fields from a Zod object schema
 */
export function getRequiredFields(schema: z.ZodTypeAny): string[] {
  if (schema instanceof z.ZodObject) {
    const shape = schema.shape;
    const required: string[] = [];

    for (const [key, value] of Object.entries(shape)) {
      // A field is required if it's not optional and not nullable without default
      if (!(value instanceof z.ZodOptional) && !(value instanceof z.ZodDefault)) {
        required.push(key);
      }
    }

    return required;
  }

  return [];
}

/**
 * Get property descriptions from a Zod object schema
 */
export function getPropertyDescriptions(schema: z.ZodTypeAny): Record<string, string> {
  const descriptions: Record<string, string> = {};

  if (schema instanceof z.ZodObject) {
    const shape = schema.shape;

    for (const [key, value] of Object.entries(shape)) {
      const desc = (value as z.ZodTypeAny).description;
      if (desc) {
        descriptions[key] = desc;
      }
    }
  }

  return descriptions;
}
