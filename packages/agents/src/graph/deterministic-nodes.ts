/**
 * Deterministic Graph Nodes
 *
 * Pure function nodes that replace LLM-based lookups.
 * These can be used directly in the graph or called by the coordinator.
 */

import type { RunnableConfig } from "@langchain/core/runnables";
import type { WorldContentPack } from "@rpg-mcp/worlds";
import type { IWorldPackManager, ISessionManager } from "@rpg-mcp/types";
import { z } from "zod";
import {
  resolveEntityLookup,
  searchEntities,
  formatEntityAsMarkdown,
  detectEntityType,
  extractEntityId,
  type LookupQuery,
  type LookupEntityType,
  type FormatOptions,
} from "@rpg-mcp/tools";

/**
 * Zod schema for research node state validation
 */
const ResearchNodeStateSchema = z.object({
  worldPackId: z.string().optional(),
  researchQuery: z.string().optional(),
  gmAccess: z.boolean().optional(),
});

// ============================================================================
// Types
// ============================================================================

/**
 * Research query with optional type hint
 */
export interface ResearchQuery {
  /** The natural language query */
  query: string;
  /** Entity type hint (if known) */
  typeHint?: LookupEntityType;
  /** Whether this is GM-level access (includes secrets) */
  gmAccess?: boolean;
  /** Session ID for context */
  sessionId?: string;
  /** World pack ID */
  worldPackId: string;
}

/**
 * Research result
 */
export interface ResearchResult {
  /** Whether the lookup was successful */
  success: boolean;
  /** Formatted markdown result */
  markdown: string;
  /** Entity type that was found */
  entityType?: LookupEntityType;
  /** Entity ID that was found */
  entityId?: string;
  /** Error message if unsuccessful */
  error?: string;
}

/**
 * Context for deterministic nodes
 */
export interface DeterministicNodeContext {
  worldPacks: IWorldPackManager;
  sessions?: ISessionManager;
}

// ============================================================================
// Pure Research Function
// ============================================================================

/**
 * Perform a deterministic world pack lookup
 *
 * This replaces the GM Researcher subagent for simple lookups.
 * Uses keyword detection and fuzzy matching instead of LLM.
 *
 * @param pack - World content pack
 * @param query - Research query
 * @returns Research result with formatted markdown
 */
export function researchWorldPack(
  pack: WorldContentPack,
  query: ResearchQuery
): ResearchResult {
  // Normalize gmAccess at the top - default to true (GM access)
  const isGm = query.gmAccess ?? true;

  // Detect entity type from query
  const entityType = query.typeHint ?? detectEntityType(query.query);

  if (!entityType) {
    // Try search across all types if no type detected
    const searchResults = searchEntities(pack, query.query, undefined, 5);

    if (searchResults.length === 0) {
      return {
        success: false,
        markdown: `No entities found matching "${query.query}"`,
        error: "No matches found",
      };
    }

    // If we found matches, use the best one
    const best = searchResults[0];
    const lookupResult = resolveEntityLookup(pack, {
      type: best.type,
      id: best.id,
      includeSecrets: isGm,
      resolveReferences: true,
    });

    const formatOptions: FormatOptions = {
      template: "full",
      accessLevel: isGm ? "gm" : "player",
      includeReferences: true,
    };

    const markdown = formatEntityAsMarkdown(lookupResult, formatOptions);

    // Add search context
    const searchContext =
      searchResults.length > 1
        ? `\n\n---\n\n*Other matches: ${searchResults
            .slice(1)
            .map((r) => `${r.name} (${r.type})`)
            .join(", ")}*`
        : "";

    return {
      success: true,
      markdown: markdown + searchContext,
      entityType: best.type,
      entityId: best.id,
    };
  }

  // Extract entity ID from query
  const entityId = extractEntityId(query.query);

  if (!entityId) {
    // Search within the detected type
    const searchResults = searchEntities(pack, query.query, [entityType], 5);

    if (searchResults.length === 0) {
      return {
        success: false,
        markdown: `No ${entityType} found matching "${query.query}"`,
        error: "No matches found",
      };
    }

    // Use the best match
    const best = searchResults[0];
    const lookupResult = resolveEntityLookup(pack, {
      type: entityType,
      id: best.id,
      includeSecrets: isGm,
      resolveReferences: true,
    });

    const formatOptions: FormatOptions = {
      template: "full",
      accessLevel: isGm ? "gm" : "player",
      includeReferences: true,
    };

    return {
      success: true,
      markdown: formatEntityAsMarkdown(lookupResult, formatOptions),
      entityType,
      entityId: best.id,
    };
  }

  // Direct lookup
  const lookupQuery: LookupQuery = {
    type: entityType,
    id: entityId,
    includeSecrets: isGm,
    resolveReferences: true,
  };

  const lookupResult = resolveEntityLookup(pack, lookupQuery);

  const formatOptions: FormatOptions = {
    template: "full",
    accessLevel: isGm ? "gm" : "player",
    includeReferences: true,
  };

  const markdown = formatEntityAsMarkdown(lookupResult, formatOptions);

  return {
    success: lookupResult.found,
    markdown,
    entityType,
    entityId,
    error: lookupResult.error,
  };
}

// ============================================================================
// Graph Node Functions
// ============================================================================

/**
 * Create a deterministic research node for the graph
 *
 * This node can replace GM Researcher calls by doing pure function lookups.
 *
 * @param ctx - Node context with world pack manager
 * @returns Node function
 */
export function createResearchNode(ctx: DeterministicNodeContext) {
  return async function researchNode(
    state: { worldPackId?: string; researchQuery?: string; gmAccess?: boolean },
    _config: RunnableConfig
  ): Promise<{ researchResult?: ResearchResult }> {
    // Validate state schema
    const parseResult = ResearchNodeStateSchema.safeParse(state);
    if (!parseResult.success) {
      return {
        researchResult: {
          success: false,
          markdown: `Invalid state: ${parseResult.error.message}`,
          error: "Schema validation failed",
        },
      };
    }

    const { worldPackId, researchQuery, gmAccess } = parseResult.data;

    if (!worldPackId || !researchQuery) {
      return {
        researchResult: {
          success: false,
          markdown: "Missing worldPackId or researchQuery",
          error: "Missing required parameters",
        },
      };
    }

    // Load world pack
    const pack = await ctx.worldPacks.get(worldPackId);
    if (!pack) {
      return {
        researchResult: {
          success: false,
          markdown: `World pack not found: ${worldPackId}`,
          error: "World pack not found",
        },
      };
    }

    // Perform lookup
    // IWorldPackManager.get() returns `unknown` to avoid circular dep; cast to WorldContentPack is safe here
    const result = researchWorldPack(pack as WorldContentPack, {
      query: researchQuery,
      worldPackId,
      gmAccess: gmAccess ?? true,
    });

    return { researchResult: result };
  };
}

/**
 * Multi-entity research - look up multiple entities at once
 */
export function multiEntityResearch(
  pack: WorldContentPack,
  queries: Array<{ type: LookupEntityType; id: string }>,
  gmAccess: boolean = true
): ResearchResult[] {
  return queries.map((q) => {
    const lookupResult = resolveEntityLookup(pack, {
      type: q.type,
      id: q.id,
      includeSecrets: gmAccess,
      resolveReferences: true,
    });

    return {
      success: lookupResult.found,
      markdown: formatEntityAsMarkdown(lookupResult, {
        template: "summary",
        accessLevel: gmAccess ? "gm" : "player",
      }),
      entityType: q.type,
      entityId: q.id,
      error: lookupResult.error,
    };
  });
}

// ============================================================================
// Convenience Functions for Common Lookups
// ============================================================================

/**
 * Quick monster lookup for combat
 */
export function lookupMonster(
  pack: WorldContentPack,
  monsterId: string
): ResearchResult {
  return researchWorldPack(pack, {
    query: monsterId,
    typeHint: "monster",
    worldPackId: pack.meta.id,
    gmAccess: true,
  });
}

/**
 * Quick NPC lookup for dialogue
 */
export function lookupNPC(
  pack: WorldContentPack,
  npcId: string,
  gmAccess: boolean = true
): ResearchResult {
  return researchWorldPack(pack, {
    query: npcId,
    typeHint: "npc",
    worldPackId: pack.meta.id,
    gmAccess,
  });
}

/**
 * Quick location lookup for scene setting
 */
export function lookupLocation(
  pack: WorldContentPack,
  locationId: string,
  gmAccess: boolean = true
): ResearchResult {
  return researchWorldPack(pack, {
    query: locationId,
    typeHint: "location",
    worldPackId: pack.meta.id,
    gmAccess,
  });
}

/**
 * Quick situation lookup for plot tracking
 */
export function lookupSituation(
  pack: WorldContentPack,
  situationId: string
): ResearchResult {
  return researchWorldPack(pack, {
    query: situationId,
    typeHint: "situation",
    worldPackId: pack.meta.id,
    gmAccess: true,
  });
}

/**
 * Quick archetype lookup for character creation
 */
export function lookupArchetype(
  pack: WorldContentPack,
  archetypeId: string
): ResearchResult {
  return researchWorldPack(pack, {
    query: archetypeId,
    typeHint: "archetype",
    worldPackId: pack.meta.id,
    gmAccess: false, // Archetypes are player-visible
  });
}
