/**
 * NPC Generation Tool
 *
 * Generates NPCs based on the world seed.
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

const GenerateNPCsInput = z.object({
  sessionId: z.string(),
  count: z.number().min(1).max(20).optional().describe("Number of NPCs to generate (default: from world seed)"),
  focusOn: z.array(z.string()).optional().describe("Specific NPC seeds to focus on (by name)"),
});

/**
 * generate_npcs tool
 */
export const generateNPCsTool: MCPToolEntry = {
  name: "generate_npcs",
  description: "Generate NPCs based on the world seed. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      count: { type: "number", description: "Number of NPCs to generate" },
      focusOn: { type: "array", items: { type: "string" }, description: "Specific NPC seeds to focus on" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateNPCsInput.parse(args);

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
      aesthetic: { tone: string; themes: string[] };
      coreConflict: string;
      npcSeeds: Array<{ name: string; concept: string }>;
      locationSeeds: Array<{ name: string; concept: string }>;
      rules?: WorldRulesConfig;
    };

    const stepId = randomUUID();
    const npcSeeds = input.focusOn
      ? worldSeed.npcSeeds.filter(n => input.focusOn!.includes(n.name))
      : worldSeed.npcSeeds;
    const count = input.count || npcSeeds.length;

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "npcs",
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
      addManifestStep(manifest, "npcs", "npcs.json");
      manifest.status = "generating";
      await writeManifest(input.sessionId, manifest);
    }

    // Build rules section from seed (uses defaults if no custom rules)
    const rulesSection = buildRulesPromptSection(worldSeed.rules);

    const systemPrompt = `You are an NPC designer for tabletop RPGs. Create memorable characters with clear motivations that drive interesting interactions.

${rulesSection}

### NPC Design Guidelines
- Each NPC needs a clear narrative role (quest_giver, ally, obstacle, information, antagonist, merchant, background)
- Personality should be distinct and easy to roleplay
- Motivation drives their actions and creates hooks
- Dialogue hints help GMs voice the character
- Include where they can be found (location IDs)
- Relationships create webs of intrigue
- Secrets add depth and discovery opportunities

Output valid JSON only.`;

    const userPrompt = `Generate ${count} NPCs for this world:

World: ${worldSeed.name}
Tone: ${worldSeed.aesthetic.tone}
Themes: ${worldSeed.aesthetic.themes.join(", ")}
Core Conflict: ${worldSeed.coreConflict}

NPC seeds to develop:
${npcSeeds.slice(0, count).map((n, i) => `${i + 1}. ${n.name}: ${n.concept}`).join("\n")}

Locations where NPCs might be found:
${worldSeed.locationSeeds.map(l => `- ${l.name}: ${l.concept}`).join("\n")}

Output a JSON object:
{
  "npcs": [
    {
      "id": "npc:slug-name",
      "name": "NPC Name",
      "description": "Physical description and role",
      "personality": "Key personality traits and quirks",
      "motivation": "What drives this NPC's actions",
      "attitude": "friendly|neutral|hostile|unknown",
      "dialogueHints": [
        "Example speech pattern or catchphrase",
        "Topic they like to discuss",
        "How they react to strangers"
      ],
      "narrativeRole": "quest_giver|ally|obstacle|information|antagonist|merchant|background",
      "locations": ["location:where-they-can-be-found"],
      "relationships": {
        "npc:other-npc-id": "Description of relationship"
      },
      "secrets": ["Something hidden about this NPC"]
    }
  ]
}

Notes:
- Mix narrative roles for variety
- Create relationship connections between NPCs
- Secrets are optional but add depth
- Dialogue hints should make the NPC easy to voice

Return ONLY the JSON object, no markdown formatting.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldNPC[]",
      },
      stepId,
      message: `NPC generation initiated for ${count} NPCs. Execute the prompt and call save_generation_result.`,
    };
  },
};

export const npcTools = [generateNPCsTool];
