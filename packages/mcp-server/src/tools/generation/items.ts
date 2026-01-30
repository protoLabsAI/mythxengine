/**
 * Item Generation Tool
 *
 * Generates items based on the world seed.
 */

import { z } from "zod";
import { randomUUID } from "crypto";
import type { MCPToolEntry, WorldRulesConfig } from "@rpg-mcp/types";
import {
  sessionManager,
  readManifest,
  writeManifest,
  addManifestStep,
} from "../../state/manager.js";
import { buildRulesPromptSection } from "./rules-prompt.js";

const GenerateItemsInput = z.object({
  sessionId: z.string(),
  count: z.number().min(1).max(50).optional().default(20).describe("Number of items to generate"),
  kinds: z.array(z.enum(["weapon", "armor", "consumable", "special", "misc"])).optional().describe("Item kinds to include"),
});

/**
 * generate_items tool
 */
export const generateItemsTool: MCPToolEntry = {
  name: "generate_items",
  description: "Generate items based on the world seed. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      count: { type: "number", description: "Number of items to generate (default: 20)" },
      kinds: {
        type: "array",
        items: { type: "string", enum: ["weapon", "armor", "consumable", "special", "misc"] },
        description: "Item kinds to include"
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateItemsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.generation?.worldSeed) {
      throw new Error("World seed not found. Call generate_world_seed first.");
    }

    const worldSeed = session.generation.worldSeed as {
      name: string;
      tagline: string;
      aesthetic: { visualStyle: string; tone: string; themes: string[] };
      settings: { lethality: string; magicLevel: string; technologyLevel: string };
      archetypeSeeds: Array<{ name: string; concept: string }>;
      rules?: WorldRulesConfig;
    };

    const stepId = randomUUID();
    const count = input.count || 20;
    const kinds = input.kinds || ["weapon", "armor", "consumable", "special", "misc"];

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "items",
      startedAt: new Date().toISOString(),
      completedAt: null,
      status: "in_progress",
      generatedIds: [],
    });
    session.generation.status = "generating";
    await sessionManager.save(session);

    // Update manifest
    const manifest = await readManifest(input.sessionId);
    if (manifest) {
      addManifestStep(manifest, "items", "items.json");
      manifest.status = "generating";
      await writeManifest(input.sessionId, manifest);
    }

    // Build rules section from seed (uses defaults if no custom rules)
    const rulesSection = buildRulesPromptSection(worldSeed.rules);

    const systemPrompt = `You are an item designer for tabletop RPGs. Create thematic, useful items that fit the world and support different playstyles.

${rulesSection}

### Item Design Guidelines
- Weapons use damage dice (d4=light, d6=standard, d8=heavy, d10=two-handed, d12=devastating)
- Weapons specify which ability they use for attacks (reference the abilities above)
- Armor provides damage reduction (1=light, 2=medium, 3=heavy)
- Consumables have limited uses and clear effects
- Items should reference the world's technology level and aesthetic
- Include items that support each archetype's playstyle

Output valid JSON only.`;

    // Calculate distribution
    const distribution: Record<string, number> = {};
    const perKind = Math.floor(count / kinds.length);
    const remainder = count % kinds.length;
    kinds.forEach((kind, i) => {
      distribution[kind] = perKind + (i < remainder ? 1 : 0);
    });

    const userPrompt = `Generate ${count} items for this world:

World: ${worldSeed.name}
Tone: ${worldSeed.aesthetic.tone}
Technology Level: ${worldSeed.settings.technologyLevel}
Magic Level: ${worldSeed.settings.magicLevel}
Lethality: ${worldSeed.settings.lethality}

Archetypes that need equipment:
${worldSeed.archetypeSeeds.map(a => `- ${a.name}: ${a.concept}`).join("\n")}

Item distribution:
${Object.entries(distribution).map(([kind, n]) => `- ${kind}: ${n} items`).join("\n")}

Output a JSON object:
{
  "items": [
    {
      "id": "item:slug-name",
      "name": "Item Name",
      "kind": "weapon|armor|consumable|special|misc",
      "description": "What the item is and does",
      "flavor": "Evocative description or lore",
      "tags": ["melee", "ranged", "magical", "etc"],
      "slots": 1,
      "weapon": {
        "damage": "d6",
        "ability": "STR|AGI|WIT|CON",
        "properties": ["optional", "tags"]
      },
      "armor": {
        "damageReduction": 1,
        "properties": ["optional", "tags"]
      },
      "consumable": {
        "uses": 1,
        "effect": "mechanical effect",
        "effectDescription": "narrative description"
      }
    }
  ]
}

Notes:
- Include weapon object only for weapons
- Include armor object only for armor
- Include consumable object only for consumables
- special and misc items have no subtype objects

Return ONLY the JSON object, no markdown formatting.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldItem[]",
      },
      stepId,
      message: `Item generation initiated for ${count} items. Execute the prompt and call save_generation_result.`,
    };
  },
};

export const itemTools = [generateItemsTool];
