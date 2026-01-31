/**
 * List World Packs Tool
 */

import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";

export const ListWorldPacksInputSchema = z.object({});

export interface WorldPackSummary {
  id: string;
  name: string;
  tagline: string;
  contentCounts: {
    archetypes: number;
    monsters: number;
    items: number;
    encounters: number;
    locations: number;
    npcs: number;
  };
}

export interface ListWorldPacksOutput {
  count: number;
  packs: WorldPackSummary[];
}

export const listWorldPacksTool = defineSharedTool({
  name: "list_world_packs",
  description: "List all saved world packs with their metadata and content counts.",
  inputSchema: ListWorldPacksInputSchema,
  handler: async (_input, ctx): Promise<ListWorldPacksOutput> => {
    const packIds = await ctx.worldPacks.list();

    const packs: WorldPackSummary[] = [];
    for (const id of packIds) {
      const pack = await ctx.worldPacks.get(id);
      if (!pack) continue;

      // Type assertion - worldPacks.get returns unknown but we know the structure
      const typedPack = pack as {
        meta: { id: string; name: string; tagline: string };
        archetypes: Record<string, unknown>;
        monsters: Record<string, unknown>;
        items: Record<string, unknown>;
        encounters: Record<string, unknown>;
        locations: Record<string, unknown>;
        npcs: Record<string, unknown>;
      };

      packs.push({
        id: typedPack.meta.id,
        name: typedPack.meta.name,
        tagline: typedPack.meta.tagline,
        contentCounts: {
          archetypes: Object.keys(typedPack.archetypes).length,
          monsters: Object.keys(typedPack.monsters).length,
          items: Object.keys(typedPack.items).length,
          encounters: Object.keys(typedPack.encounters).length,
          locations: Object.keys(typedPack.locations).length,
          npcs: Object.keys(typedPack.npcs).length,
        },
      });
    }

    return {
      count: packs.length,
      packs,
    };
  },
});
