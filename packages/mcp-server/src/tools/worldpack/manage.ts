/**
 * World Pack Management Tools
 *
 * List, load, and delete world packs.
 */

import { z } from "zod";
import type { MCPToolEntry } from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";
import { worldPackManager } from "../../state/worldpacks.js";

/** Pack sections that hold entities keyed by id, paged by load_world_pack. */
const ENTITY_SECTIONS = [
  "archetypes",
  "items",
  "monsters",
  "encounters",
  "conditions",
  "locations",
  "npcs",
  "factions",
  "situations",
  "arcs",
] as const;
type EntitySection = (typeof ENTITY_SECTIONS)[number];

const SECTIONS = [...ENTITY_SECTIONS, "rules", "narrativeGuidance"] as const;

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

/**
 * Characters a page may take as sent. The MCP server sends a result as
 * indented JSON (server.ts), so that is what is measured; clients cap tool
 * results (protoAgent: 50,000 characters) and this leaves headroom.
 */
const PAGE_CHAR_BUDGET = 40_000;
const sentLength = (value: unknown) => JSON.stringify(value, null, 2).length;

/** The lookup tool, and its id argument, that reads one entity of each section. */
const LOOKUP: Record<EntitySection, { tool: string; idArg: string }> = {
  archetypes: { tool: "get_archetype", idArg: "archetypeId" },
  items: { tool: "get_item", idArg: "itemId" },
  monsters: { tool: "get_monster", idArg: "monsterId" },
  encounters: { tool: "get_encounter", idArg: "encounterId" },
  conditions: { tool: "get_condition", idArg: "conditionId" },
  locations: { tool: "get_location", idArg: "locationId" },
  npcs: { tool: "get_npc", idArg: "npcId" },
  factions: { tool: "get_faction", idArg: "factionId" },
  situations: { tool: "get_situation", idArg: "situationId" },
  arcs: { tool: "get_arc", idArg: "arcId" },
};

const LoadWorldPackInput = z
  .object({
    packId: z.string(),
    section: z.enum(SECTIONS).optional(),
    offset: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    full: z.boolean().default(false),
  })
  .refine((input) => !(input.full && input.section), {
    message: "Pass either `section` or `full: true`, not both",
  });

/**
 * Replace inline `data:` payloads (embedded images) with a short note.
 * One inline image is tens of kilobytes, more than a whole page of text.
 */
function omitInlineData(value: unknown): unknown {
  if (typeof value === "string") {
    return value.startsWith("data:") && value.length > 256
      ? `(inline data omitted, ${Math.round(value.length / 1024)} KB)`
      : value;
  }
  if (Array.isArray(value)) return value.map(omitInlineData);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, omitInlineData(v)]));
  }
  return value;
}

function sectionRecords(pack: WorldContentPack, section: EntitySection): Record<string, unknown> {
  return (pack[section] as Record<string, unknown> | undefined) ?? {};
}

const DeleteWorldPackInput = z.object({
  packId: z.string(),
});

/**
 * list_world_packs tool
 */
export const listWorldPacksTool: MCPToolEntry = {
  name: "list_world_packs",
  description: "List all saved world packs.",
  inputSchema: {
    type: "object",
    properties: {},
  },
  handler: async () => {
    const packIds = await worldPackManager.list();

    const packs = await Promise.all(
      packIds.map(async (id) => {
        const pack = await worldPackManager.get(id);
        if (!pack) return null;
        return {
          id: pack.meta.id,
          name: pack.meta.name,
          tagline: pack.meta.tagline,
          contentCounts: {
            archetypes: Object.keys(pack.archetypes).length,
            monsters: Object.keys(pack.monsters).length,
            items: Object.keys(pack.items).length,
            encounters: Object.keys(pack.encounters).length,
            locations: Object.keys(pack.locations).length,
            npcs: Object.keys(pack.npcs).length,
          },
        };
      })
    );

    return {
      count: packs.filter(Boolean).length,
      packs: packs.filter(Boolean),
    };
  },
};

/**
 * load_world_pack tool
 *
 * A whole pack is far larger than an MCP client will take in one tool
 * result, so by default this returns the pack's meta and section counts.
 * Sections come a page at a time; the whole pack only on request.
 */
export const loadWorldPackTool: MCPToolEntry = {
  name: "load_world_pack",
  description:
    "Inspect a saved world pack. By default returns its meta and how many entities each section holds. " +
    "Pass `section` to page through one section's entities (`offset`/`limit`), or `rules` / `narrativeGuidance` to read those blocks. " +
    "`full: true` returns the entire pack, which is usually too large for one tool result; use it only for export or migration. " +
    "For play, use load_world_summary and the get_* lookups (get_npc, get_location, …) instead.",
  inputSchema: {
    type: "object",
    properties: {
      packId: { type: "string", description: "Pack ID to load" },
      section: {
        type: "string",
        enum: [...SECTIONS],
        description:
          "Section to read. Entity sections are paged; rules and narrativeGuidance are returned whole.",
      },
      offset: {
        type: "integer",
        minimum: 0,
        description: "First entity of the page (entity sections only, default 0)",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: MAX_PAGE_SIZE,
        description: `Most entities per page (entity sections only, default ${DEFAULT_PAGE_SIZE}). Pages also stop at a size limit; follow \`nextOffset\`.`,
      },
      full: {
        type: "boolean",
        description: "Return the entire pack. Large; not for use with `section`.",
      },
    },
    required: ["packId"],
  },
  handler: async (args: unknown) => {
    const input = LoadWorldPackInput.parse(args);

    const pack = await worldPackManager.get(input.packId);
    if (!pack) {
      throw new Error(`World pack not found: ${input.packId}`);
    }

    if (input.full) {
      return { pack };
    }

    if (input.section === "rules" || input.section === "narrativeGuidance") {
      // Not `content`: the MCP server passes a result with a top-level
      // `content` through as an already-formatted MCP result.
      return {
        packId: input.packId,
        section: input.section,
        block: omitInlineData(pack[input.section] ?? null),
      };
    }

    if (input.section) {
      const section = input.section;
      // Keyed entries: the get_* lookups find an entity by its key, which
      // an imported pack need not keep equal to the entity's own `id`.
      const records = Object.entries(sectionRecords(pack, section));
      const page = (entries: unknown[], nextOffset: number) => ({
        packId: input.packId,
        section,
        total: records.length,
        offset: input.offset,
        entries,
        ...(nextOffset < records.length ? { nextOffset } : {}),
      });

      // Fill the page up to `limit` entities or the character budget,
      // whichever comes first. An entity too big for a page of its own is
      // replaced by a pointer to its lookup tool, so every page fits.
      const entries: unknown[] = [];
      let next = input.offset;
      while (next < records.length && entries.length < input.limit) {
        const [key, record] = records[next];
        const entry = omitInlineData(record);
        if (sentLength(page([...entries, entry], next + 1)) > PAGE_CHAR_BUDGET) {
          if (entries.length > 0) break;
          const { name } = record as { name?: string };
          const { tool, idArg } = LOOKUP[section];
          entries.push({
            id: key,
            name,
            omitted: `Too large for a page (${Math.round(sentLength(entry) / 1024)} KB). Read it with ${tool} ({ packId, ${idArg}: "${key}" }).`,
          });
        } else {
          entries.push(entry);
        }
        next++;
      }
      return page(entries, next);
    }

    return {
      packId: input.packId,
      meta: omitInlineData(pack.meta),
      sections: Object.fromEntries(
        ENTITY_SECTIONS.map((section) => [
          section,
          Object.keys(sectionRecords(pack, section)).length,
        ])
      ),
      hasRules: pack.rules !== undefined,
      next: "Page a section with `section` (+ `offset`/`limit`). For play, use load_world_summary and the get_* lookups.",
    };
  },
};

/**
 * delete_world_pack tool
 */
export const deleteWorldPackTool: MCPToolEntry = {
  name: "delete_world_pack",
  description: "Delete a saved world pack.",
  inputSchema: {
    type: "object",
    properties: {
      packId: { type: "string", description: "Pack ID to delete" },
    },
    required: ["packId"],
  },
  handler: async (args: unknown) => {
    const input = DeleteWorldPackInput.parse(args);

    const pack = await worldPackManager.get(input.packId);
    if (!pack) {
      throw new Error(`World pack not found: ${input.packId}`);
    }

    await worldPackManager.delete(input.packId);

    return {
      message: `World pack deleted: ${pack.meta.name}`,
      packId: input.packId,
    };
  },
};

export const manageTools = [listWorldPacksTool, loadWorldPackTool, deleteWorldPackTool];
