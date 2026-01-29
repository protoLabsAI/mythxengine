/**
 * Validate World Pack Tool
 *
 * Checks a world pack for completeness and consistency.
 */

import { z } from "zod";
import type { MCPToolEntry } from "@rpg-mcp/types";
import type { WorldContentPack, ValidationResult, ValidationIssue } from "@rpg-mcp/worlds";
import { sessionManager } from "../../state/manager.js";
import { worldPackManager } from "../../state/worldpacks.js";

const ValidateWorldPackInput = z.object({
  sessionId: z.string().optional().describe("Session ID (if validating from session)"),
  packId: z.string().optional().describe("Pack ID (if validating saved pack)"),
});

/**
 * validate_world_pack tool
 */
export const validateWorldPackTool: MCPToolEntry = {
  name: "validate_world_pack",
  description: "Check a world pack for completeness, consistency, and broken references.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID (if validating from session)" },
      packId: { type: "string", description: "Pack ID (if validating saved pack)" },
    },
  },
  handler: async (args: unknown) => {
    const input = ValidateWorldPackInput.parse(args);

    if (!input.sessionId && !input.packId) {
      throw new Error("Either sessionId or packId must be provided");
    }

    let worldPack: WorldContentPack | null = null;

    if (input.packId) {
      worldPack = await worldPackManager.get(input.packId);
      if (!worldPack) {
        throw new Error(`World pack not found: ${input.packId}`);
      }
    } else if (input.sessionId) {
      const session = await sessionManager.get(input.sessionId);
      if (!session) {
        throw new Error(`Session not found: ${input.sessionId}`);
      }
      if (!session.generation?.worldPackId) {
        throw new Error("No assembled world pack in session. Call assemble_world_pack first.");
      }
      worldPack = await worldPackManager.get(session.generation.worldPackId);
      if (!worldPack) {
        throw new Error(`World pack not found: ${session.generation.worldPackId}`);
      }
    }

    if (!worldPack) {
      throw new Error("Could not load world pack");
    }

    // Validate the world pack
    const result = validatePack(worldPack);

    return {
      packId: worldPack.meta.id,
      name: worldPack.meta.name,
      ...result,
    };
  },
};

/**
 * Validate a world pack and return issues
 */
function validatePack(pack: WorldContentPack): ValidationResult {
  const issues: ValidationIssue[] = [];
  const allIds = new Set<string>();
  const seenIds = new Set<string>();
  let missingReferences = 0;
  let duplicateIds = 0;

  // Collect all IDs
  const collectIds = (record: Record<string, { id: string }>, prefix: string) => {
    for (const [key, value] of Object.entries(record)) {
      if (seenIds.has(value.id)) {
        duplicateIds++;
        issues.push({
          type: "error",
          path: `${prefix}.${key}`,
          message: `Duplicate ID: ${value.id}`,
        });
      }
      seenIds.add(value.id);
      allIds.add(value.id);
    }
  };

  collectIds(pack.archetypes, "archetypes");
  collectIds(pack.items, "items");
  collectIds(pack.monsters, "monsters");
  collectIds(pack.encounters, "encounters");
  collectIds(pack.conditions, "conditions");
  collectIds(pack.locations, "locations");
  collectIds(pack.npcs, "npcs");
  if (pack.factions) {
    collectIds(pack.factions, "factions");
  }

  // Check references
  const checkRef = (ref: string, context: string) => {
    if (!allIds.has(ref)) {
      missingReferences++;
      issues.push({
        type: "warning",
        path: context,
        message: `Missing reference: ${ref}`,
      });
    }
  };

  // Check archetype starting items
  for (const [id, archetype] of Object.entries(pack.archetypes)) {
    for (const itemId of archetype.startingItems) {
      checkRef(itemId, `archetypes.${id}.startingItems`);
    }
  }

  // Check encounter monster references
  for (const [id, encounter] of Object.entries(pack.encounters)) {
    if (encounter.combat?.monsters) {
      for (const spawn of encounter.combat.monsters) {
        checkRef(spawn.monsterId, `encounters.${id}.combat.monsters`);
      }
    }
    if (encounter.social?.npcIds) {
      for (const npcId of encounter.social.npcIds) {
        checkRef(npcId, `encounters.${id}.social.npcIds`);
      }
    }
  }

  // Check location references
  for (const [id, location] of Object.entries(pack.locations)) {
    for (const connId of location.connections) {
      checkRef(connId, `locations.${id}.connections`);
    }
    for (const encId of location.encounters) {
      checkRef(encId, `locations.${id}.encounters`);
    }
    for (const npcId of location.npcs) {
      checkRef(npcId, `locations.${id}.npcs`);
    }
  }

  // Check NPC location references
  for (const [id, npc] of Object.entries(pack.npcs)) {
    if (npc.locations) {
      for (const locId of npc.locations) {
        checkRef(locId, `npcs.${id}.locations`);
      }
    }
  }

  // Check minimum content
  if (Object.keys(pack.archetypes).length === 0) {
    issues.push({
      type: "error",
      path: "archetypes",
      message: "No archetypes defined",
    });
  }

  if (Object.keys(pack.locations).length === 0) {
    issues.push({
      type: "warning",
      path: "locations",
      message: "No locations defined",
    });
  }

  if (!pack.narrativeGuidance.openingScenes.length) {
    issues.push({
      type: "warning",
      path: "narrativeGuidance.openingScenes",
      message: "No opening scenes defined",
    });
  }

  // Calculate totals
  const totalItems =
    Object.keys(pack.archetypes).length +
    Object.keys(pack.items).length +
    Object.keys(pack.monsters).length +
    Object.keys(pack.encounters).length +
    Object.keys(pack.conditions).length +
    Object.keys(pack.locations).length +
    Object.keys(pack.npcs).length +
    (pack.factions ? Object.keys(pack.factions).length : 0);

  const errorCount = issues.filter(i => i.type === "error").length;

  return {
    valid: errorCount === 0,
    issues,
    stats: {
      totalItems,
      missingReferences,
      duplicateIds,
    },
  };
}

export const validateTools = [validateWorldPackTool];
