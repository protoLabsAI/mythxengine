/**
 * Assemble World Pack Tool
 *
 * Combines all generated content into a complete WorldContentPack.
 */

import { z } from "zod";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { merge } from "lodash-es";
import type { MCPToolEntry, WorldRulesConfig } from "@rpg-mcp/types";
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
import {
  sessionManager,
  readManifest,
  readStepFile,
  listExpansionFiles,
  writeManifest,
} from "../../state/manager.js";
import { saveWorldPack, getWorldBooksDir } from "../../state/worldpacks.js";
import { generateOverview, generateCheatsheet } from "./docs-generator.js";

const AssembleWorldPackInput = z.object({
  sessionId: z.string(),
});

/**
 * assemble_world_pack tool
 */
export const assembleWorldPackTool: MCPToolEntry = {
  name: "assemble_world_pack",
  description: "Combine all generated content into a complete WorldContentPack and save it.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = AssembleWorldPackInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.generation) {
      throw new Error("No generation session found");
    }

    // Try to get world seed from session, fall back to file
    let worldSeed = session.generation.worldSeed as {
      id: string;
      name: string;
      tagline: string;
      aesthetic: { visualStyle: string; tone: string; themes: string[]; inspirations: string[] };
      settings: { lethality: string; magicLevel: string; technologyLevel: string; supernaturalPresence: string };
      rules?: WorldRulesConfig;
    } | null;

    if (!worldSeed) {
      // Fallback: try to read from step file
      worldSeed = (await readStepFile(input.sessionId, "seed.json")) as typeof worldSeed;
    }

    if (!worldSeed) {
      throw new Error("World seed not found. Call generate_world_seed first.");
    }

    // Get content from session, with file fallback for empty arrays
    const content = await getContentWithFallback(input.sessionId, session.generation.generatedContent);
    const expansions = await getExpansionsWithFallback(input.sessionId, session.generation.expansions);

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
        lethality: worldSeed.settings.lethality as "low" | "medium" | "high" | "brutal",
        magicLevel: worldSeed.settings.magicLevel as "none" | "rare" | "common" | "high",
        technologyLevel: worldSeed.settings.technologyLevel as "primitive" | "medieval" | "renaissance" | "industrial" | "modern" | "futuristic",
        supernaturalPresence: worldSeed.settings.supernaturalPresence as "subtle" | "common" | "pervasive",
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
    await saveWorldPack(packId, worldPack);

    // Generate and save documentation
    const booksDir = getWorldBooksDir(packId);
    await mkdir(booksDir, { recursive: true });

    const overview = generateOverview(worldPack);
    const cheatsheet = generateCheatsheet(worldPack);

    await writeFile(join(booksDir, "overview.md"), overview, "utf-8");
    await writeFile(join(booksDir, "cheatsheet.md"), cheatsheet, "utf-8");

    // Update session
    session.generation.worldPackId = packId;
    session.generation.status = "complete";
    await sessionManager.save(session);

    // Update manifest status
    const manifest = await readManifest(input.sessionId);
    if (manifest) {
      manifest.status = "complete";
      await writeManifest(input.sessionId, manifest);
    }

    return {
      message: `World pack assembled and saved with documentation`,
      packId,
      name: meta.name,
      contentCounts: meta.contentCounts,
      docs: {
        overview: `${booksDir}/overview.md`,
        cheatsheet: `${booksDir}/cheatsheet.md`,
      },
    };
  },
};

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

/**
 * Get generated content with file fallback for empty arrays
 */
async function getContentWithFallback(
  sessionId: string,
  content: {
    archetypes: unknown[];
    monsters: unknown[];
    items: unknown[];
    encounters: unknown[];
    locations: unknown[];
    npcs: unknown[];
    conditions: unknown[];
    factions: unknown[];
    narrative: unknown | null;
    situations: unknown[];
    arcs: unknown[];
  }
): Promise<typeof content> {
  const result = { ...content };

  // Helper to load from file if array is empty
  async function loadIfEmpty(key: keyof typeof content, filename: string) {
    if (Array.isArray(result[key]) && (result[key] as unknown[]).length === 0) {
      const data = await readStepFile(sessionId, filename);
      if (data) {
        // Handle wrapped arrays (e.g., { archetypes: [...] })
        const unwrapped = (data as Record<string, unknown>)[key] || data;
        if (Array.isArray(unwrapped)) {
          (result as Record<string, unknown>)[key] = unwrapped;
        }
      }
    }
  }

  // Load each content type from file if empty
  await loadIfEmpty("archetypes", "archetypes.json");
  await loadIfEmpty("monsters", "monsters.json");
  await loadIfEmpty("items", "items.json");
  await loadIfEmpty("encounters", "encounters.json");
  await loadIfEmpty("locations", "locations.json");
  await loadIfEmpty("npcs", "npcs.json");
  await loadIfEmpty("conditions", "conditions.json");
  await loadIfEmpty("factions", "factions.json");
  await loadIfEmpty("situations", "situations.json");
  await loadIfEmpty("arcs", "arcs.json");

  // Handle narrative specially (not an array)
  if (!result.narrative) {
    const data = await readStepFile(sessionId, "narrative.json");
    if (data) {
      result.narrative = (data as { narrative: unknown }).narrative || data;
    }
  }

  return result;
}

/**
 * Get expansions with file fallback (per-array check)
 */
async function getExpansionsWithFallback(
  sessionId: string,
  expansions: {
    locations: unknown[];
    archetypes: unknown[];
    npcs: unknown[];
    monsters: unknown[];
  }
): Promise<typeof expansions> {
  const result = { ...expansions };

  // Check each array individually and load from files if empty
  const files = await listExpansionFiles(sessionId);

  // Helper to load expansion files matching a prefix into an array
  async function loadIfEmpty(
    key: keyof typeof result,
    prefix: string
  ): Promise<void> {
    if (result[key].length === 0) {
      for (const file of files) {
        if (file.startsWith(prefix)) {
          const data = await readStepFile(sessionId, `expansions/${file}`);
          if (data) {
            result[key].push(data);
          }
        }
      }
    }
  }

  // Load each expansion type independently if its array is empty
  await loadIfEmpty("locations", "location-");
  await loadIfEmpty("archetypes", "archetype-");
  await loadIfEmpty("npcs", "npc-");
  await loadIfEmpty("monsters", "monster-");

  return result;
}

export const assembleTools = [assembleWorldPackTool];

// Export merge utility for testing
export { mergeById };
