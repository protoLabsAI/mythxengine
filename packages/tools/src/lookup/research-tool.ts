/**
 * Deterministic Research Tool
 *
 * A shared tool that performs deterministic world pack lookups.
 * Provides fast (~5ms) entity lookups without LLM calls.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";
import {
  getCollection,
  resolveEntityLookup,
  searchEntities,
  type LookupEntityType,
} from "./entity-resolver.js";
import { formatEntityAsMarkdown } from "./formatter.js";
import { capTextWindow } from "../shared/result-caps.js";

/**
 * Max characters of formatted markdown returned by quick_research. The
 * result is re-sent on every later step of a frame turn, so an overlong
 * entity is truncated at a line boundary and the rest is recovered by
 * paging quick_research itself with the marker's `offset` — no second,
 * possibly-unreachable lookup tool is named.
 */
export const MAX_RESEARCH_MARKDOWN_CHARS = 4000;

/**
 * Input schema for quick_research tool
 */
export const QuickResearchInputSchema = z.object({
  worldPackId: z.string().describe("World pack ID to search"),
  query: z.string().describe("Search query - can be entity name, ID, or natural language"),
  entityType: z
    .enum([
      "monster",
      "npc",
      "location",
      "situation",
      "archetype",
      "item",
      "encounter",
      "condition",
      "faction",
      "arc",
    ])
    .optional()
    .describe("Entity type hint (optional, will auto-detect if not provided)"),
  includeSecrets: z
    .boolean()
    .optional()
    .default(true)
    .describe("Whether to include GM-only information (default: true)"),
  resolveReferences: z
    .boolean()
    .optional()
    .default(true)
    .describe("Whether to resolve cross-references (default: true)"),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .default(0)
    .describe(
      "Character offset into the full formatted markdown, for paging a long record. Follow a truncation marker's offset to read the rest."
    ),
});

export type QuickResearchInput = z.infer<typeof QuickResearchInputSchema>;

/**
 * Output type for quick_research tool
 */
export interface QuickResearchOutput {
  found: boolean;
  entityType?: LookupEntityType;
  entityId?: string;
  entityName?: string;
  markdown: string;
  /** True when `markdown` was truncated to the size cap. */
  truncated?: boolean;
  /** Characters remaining past this window, recoverable via `nextOffset`. */
  omittedChars?: number;
  /** Offset to pass back to quick_research to read the next window. */
  nextOffset?: number;
  alternativeMatches?: Array<{ type: LookupEntityType; id: string; name: string }>;
  error?: string;
}

/**
 * Quick Research Tool
 *
 * Performs deterministic world pack lookups without LLM calls.
 * Use this instead of delegating to GM Researcher for simple lookups.
 *
 * Features:
 * - Auto-detects entity type from query
 * - Fuzzy name matching
 * - Cross-reference resolution
 * - GM vs player access levels
 * - Formatted markdown output
 */
export const quickResearchTool = defineSharedTool({
  name: "quick_research",
  description:
    "Fast deterministic world pack lookup. Use for finding monsters, NPCs, locations, items, etc. " +
    "Automatically detects entity type and does fuzzy name matching. " +
    "Pure function lookup (~5ms) with no LLM overhead.",
  inputSchema: QuickResearchInputSchema,

  handler: async (input, ctx): Promise<QuickResearchOutput> => {
    const { worldPackId, query, entityType: typeHint, includeSecrets, resolveReferences } = input;

    // Load world pack
    const pack = (await ctx.worldPacks.get(worldPackId)) as WorldContentPack | null;
    if (!pack) {
      return {
        found: false,
        markdown: `World pack not found: ${worldPackId}`,
        error: `World pack not found: ${worldPackId}`,
      };
    }

    // Detect or use provided entity type
    const entityType: LookupEntityType | undefined = typeHint;

    // Search for matches
    const searchResults = searchEntities(pack, query, entityType ? [entityType] : undefined, 10);

    // Prefer an exact id hit. A truncation marker emits the entity's exact
    // id + type as the continuation query, and that call must reassemble
    // the same record. searchEntities ranks id matches (40) below name
    // matches, so an exact id can be outscored or pushed past the window —
    // pin it when present, else resolve it directly by own-key.
    let best: { type: LookupEntityType; id: string; name: string } | undefined =
      searchResults.find((r) => r.id === query && (!entityType || r.type === entityType));

    if (!best && entityType) {
      const collection = getCollection(pack, entityType);
      if (collection && Object.hasOwn(collection, query)) {
        const entity = collection[query] as Record<string, unknown>;
        best = { type: entityType, id: query, name: (entity.name as string) ?? query };
      }
    }

    if (!best) {
      best = searchResults[0];
    }

    if (!best) {
      return {
        found: false,
        markdown: entityType
          ? `No ${entityType} found matching "${query}"`
          : `No entities found matching "${query}"`,
        error: "No matches found",
      };
    }

    const lookupResult = resolveEntityLookup(pack, {
      type: best.type,
      id: best.id,
      includeSecrets: includeSecrets ?? true,
      resolveReferences: resolveReferences ?? true,
    });

    if (!lookupResult.found) {
      return {
        found: false,
        markdown: `Entity lookup failed for ${best.type}/${best.id}`,
        error: lookupResult.error,
      };
    }

    // Format output
    const fullMarkdown = formatEntityAsMarkdown(lookupResult, {
      template: "full",
      accessLevel: includeSecrets ? "gm" : "player",
      includeReferences: resolveReferences,
    });

    // Carry any non-default access flags so the continuation renders the
    // exact same markdown. Both default to true, so a call made with
    // includeSecrets=false (or resolveReferences=false) produces a shorter
    // render; a marker that omitted the flag would resolve a different,
    // longer record — the offset would misalign and the next page could
    // surface GM-only text the caller excluded. Defaults are left out to
    // keep the marker short.
    const flagSuffix =
      (includeSecrets === false ? ", includeSecrets=false" : "") +
      (resolveReferences === false ? ", resolveReferences=false" : "");

    // Cap the markdown: the full result is re-sent on every step of the
    // turn. The marker names an exact, in-frame continuation — paging
    // quick_research itself by the entity's id + type at the next offset.
    const windowed = capTextWindow(
      fullMarkdown,
      input.offset,
      MAX_RESEARCH_MARKDOWN_CHARS,
      (nextOffset, remaining) =>
        `\n\n_[${remaining} more chars — quick_research with query="${best!.id}", entityType="${best!.type}"${flagSuffix}, offset=${nextOffset}]_`
    );

    // Build alternative matches list (excluding the chosen match)
    const alternativeMatches =
      searchResults.length > 1
        ? searchResults
            .filter((r) => r.id !== best!.id || r.type !== best!.type)
            .slice(0, 4)
            .map((r) => ({ type: r.type, id: r.id, name: r.name }))
        : undefined;

    return {
      found: true,
      entityType: best.type,
      entityId: best.id,
      entityName: best.name,
      markdown: windowed.text,
      ...(windowed.truncated
        ? { truncated: true, omittedChars: windowed.omittedChars, nextOffset: windowed.nextOffset }
        : {}),
      alternativeMatches,
    };
  },
});

/**
 * Multi-entity lookup tool for batch operations
 */
export const BatchLookupInputSchema = z.object({
  worldPackId: z.string().describe("World pack ID"),
  lookups: z
    .array(
      z.object({
        type: z.enum([
          "monster",
          "npc",
          "location",
          "situation",
          "archetype",
          "item",
          "encounter",
          "condition",
          "faction",
          "arc",
        ]),
        id: z.string(),
      })
    )
    .describe("List of entities to look up"),
  includeSecrets: z.boolean().optional().default(true),
});

export type BatchLookupInput = z.infer<typeof BatchLookupInputSchema>;

export interface BatchLookupOutput {
  results: Array<{
    type: LookupEntityType;
    id: string;
    found: boolean;
    name?: string;
    summary?: string;
  }>;
  totalFound: number;
  totalMissing: number;
}

export const batchLookupTool = defineSharedTool({
  name: "batch_lookup",
  description:
    "Look up multiple entities at once. More efficient than individual lookups. " +
    "Returns summaries for each entity.",
  inputSchema: BatchLookupInputSchema,

  handler: async (input, ctx): Promise<BatchLookupOutput> => {
    const { worldPackId, lookups, includeSecrets } = input;

    const pack = (await ctx.worldPacks.get(worldPackId)) as WorldContentPack | null;
    if (!pack) {
      return {
        results: lookups.map((l) => ({
          type: l.type,
          id: l.id,
          found: false,
        })),
        totalFound: 0,
        totalMissing: lookups.length,
      };
    }

    const results = lookups.map((lookup) => {
      const result = resolveEntityLookup(pack, {
        type: lookup.type,
        id: lookup.id,
        includeSecrets: includeSecrets ?? true,
        resolveReferences: false,
      });

      if (!result.found) {
        return {
          type: lookup.type,
          id: lookup.id,
          found: false,
        };
      }

      const entity = result.entity as Record<string, unknown>;
      return {
        type: lookup.type,
        id: lookup.id,
        found: true,
        name: entity.name as string,
        summary: formatEntityAsMarkdown(result, {
          template: "reference",
          accessLevel: includeSecrets ? "gm" : "player",
        }),
      };
    });

    const found = results.filter((r) => r.found).length;
    return {
      results,
      totalFound: found,
      totalMissing: results.length - found,
    };
  },
});

/**
 * Export research tools array
 */
import { lookupRuleTool } from "./rule-lookup.js";
export const researchTools = [quickResearchTool, batchLookupTool, lookupRuleTool];
