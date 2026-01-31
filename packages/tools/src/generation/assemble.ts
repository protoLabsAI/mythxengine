/**
 * Assemble World Pack Tool (Shared)
 *
 * Combines all generated content into a complete WorldContentPack.
 */

import { z } from "zod";
import { merge } from "lodash-es";
import { defineSharedTool } from "@rpg-mcp/types";
import type { WorldRulesConfig } from "@rpg-mcp/types";
import type {
  WorldContentPack,
  WorldMeta,
  WorldArchetype,
  WorldItem,
  WorldMonster,
  WorldEncounter,
  WorldLocation,
  WorldNPC,
  WorldCondition,
  WorldFaction,
  NarrativeGuidance,
  WorldSituation,
  WorldArc,
} from "@rpg-mcp/worlds";

export const AssembleWorldPackInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
});

export type AssembleWorldPackInput = z.infer<typeof AssembleWorldPackInputSchema>;

export interface AssembleWorldPackOutput {
  message: string;
  packId: string;
  name: string;
  contentCounts: {
    archetypes: number;
    items: number;
    monsters: number;
    encounters: number;
    conditions: number;
    locations: number;
    npcs?: number;
    factions?: number;
  };
}

interface WorldSeedForAssembly {
  id: string;
  name: string;
  tagline: string;
  aesthetic: {
    visualStyle: string;
    tone: string;
    themes: string[];
    inspirations: string[];
  };
  settings: {
    lethality: string;
    magicLevel: string;
    technologyLevel: string;
    supernaturalPresence: string;
  };
  rules?: WorldRulesConfig;
}

/**
 * Merge base content with expansions by ID using lodash deep merge
 * Expansions extend base content rather than replacing it
 */
function mergeById<T extends { id: string }>(base: T[], expanded: T[]): T[] {
  const result = new Map<string, T>();

  for (const item of base) {
    result.set(item.id, item);
  }

  for (const item of expanded) {
    const existing = result.get(item.id);
    // lodash merge mutates first arg, so clone first
    result.set(item.id, existing ? merge({}, existing, item) : item);
  }

  return Array.from(result.values());
}

/**
 * Convert array to record by ID
 */
function toRecord<T extends { id: string }>(items: T[]): Record<string, T> {
  const record: Record<string, T> = {};
  for (const item of items) {
    record[item.id] = item;
  }
  return record;
}

export const assembleWorldPackTool = defineSharedTool({
  name: "assemble_world_pack",
  description:
    "Combine all generated content into a complete WorldContentPack and save it.",
  inputSchema: AssembleWorldPackInputSchema,

  handler: async (input, ctx): Promise<AssembleWorldPackOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.generation) {
      throw new Error("No generation session found");
    }

    const worldSeed = session.generation.worldSeed as WorldSeedForAssembly | null;
    if (!worldSeed) {
      throw new Error("World seed not found. Call generate_world_seed first.");
    }

    const content = session.generation.generatedContent;
    const expansions = session.generation.expansions;

    // Merge base content with expansions
    const archetypes = mergeById(
      content.archetypes as WorldArchetype[],
      expansions.archetypes as WorldArchetype[]
    );
    const monsters = mergeById(
      content.monsters as WorldMonster[],
      expansions.monsters as WorldMonster[]
    );
    const locations = mergeById(
      content.locations as WorldLocation[],
      expansions.locations as WorldLocation[]
    );
    const npcs = mergeById(
      content.npcs as WorldNPC[],
      expansions.npcs as WorldNPC[]
    );

    // Get situations and arcs (no expansion merging for these yet)
    const situations = content.situations as WorldSituation[];
    const arcs = content.arcs as WorldArc[];

    // Build meta
    const meta: WorldMeta = {
      id: worldSeed.id,
      name: worldSeed.name,
      tagline: worldSeed.tagline,
      version: "1.0.0",
      aesthetic: {
        visualStyle: worldSeed.aesthetic.visualStyle,
        tone: worldSeed.aesthetic.tone,
        themes: worldSeed.aesthetic.themes,
        inspirations: worldSeed.aesthetic.inspirations || [],
      },
      settings: {
        lethality: worldSeed.settings.lethality as
          | "low"
          | "medium"
          | "high"
          | "brutal",
        magicLevel: worldSeed.settings.magicLevel as
          | "none"
          | "rare"
          | "common"
          | "high",
        technologyLevel: worldSeed.settings.technologyLevel as
          | "primitive"
          | "medieval"
          | "renaissance"
          | "industrial"
          | "modern"
          | "futuristic",
        supernaturalPresence: worldSeed.settings.supernaturalPresence as
          | "subtle"
          | "common"
          | "pervasive",
      },
      contentCounts: {
        archetypes: archetypes.length,
        items: (content.items as WorldItem[]).length,
        monsters: monsters.length,
        encounters: (content.encounters as WorldEncounter[]).length,
        conditions: (content.conditions as WorldCondition[]).length,
        locations: locations.length,
        npcs: npcs.length,
        factions: (content.factions as WorldFaction[]).length,
      },
    };

    // Build narrative (with defaults if not generated)
    const narrative: NarrativeGuidance = (content.narrative as NarrativeGuidance) || {
      openingScenes: [],
      plotHooks: [],
      commonConflicts: [],
      resolutionPatterns: [],
    };

    // Assemble the world pack
    const worldPack: WorldContentPack = {
      meta,
      archetypes: toRecord(archetypes),
      items: toRecord(content.items as WorldItem[]),
      monsters: toRecord(monsters),
      encounters: toRecord(content.encounters as WorldEncounter[]),
      conditions: toRecord(content.conditions as WorldCondition[]),
      locations: toRecord(locations),
      npcs: toRecord(npcs),
      factions: toRecord(content.factions as WorldFaction[]),
      situations: situations.length > 0 ? toRecord(situations) : undefined,
      arcs: arcs.length > 0 ? toRecord(arcs) : undefined,
      narrativeGuidance: narrative,
      // Include rules configuration from seed (if provided)
      rules: worldSeed.rules,
    };

    // Save the world pack
    const packId = worldSeed.id;
    await ctx.worldPacks.save(packId, worldPack);

    // Update session
    session.generation.worldPackId = packId;
    session.generation.status = "complete";
    await ctx.sessions.save(session);

    return {
      message: `World pack assembled and saved`,
      packId,
      name: meta.name,
      contentCounts: meta.contentCounts,
    };
  },
});

// Export merge utility for testing
export { mergeById };
