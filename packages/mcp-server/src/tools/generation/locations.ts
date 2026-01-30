/**
 * Location Generation Tool
 *
 * Generates locations based on the world seed.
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

const GenerateLocationsInput = z.object({
  sessionId: z.string(),
  count: z.number().min(1).max(20).optional().describe("Number of locations to generate (default: from world seed)"),
  focusOn: z.array(z.string()).optional().describe("Specific location seeds to focus on (by name)"),
});

/**
 * generate_locations tool
 */
export const generateLocationsTool: MCPToolEntry = {
  name: "generate_locations",
  description: "Generate locations based on the world seed. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      count: { type: "number", description: "Number of locations to generate" },
      focusOn: { type: "array", items: { type: "string" }, description: "Specific location seeds to focus on" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateLocationsInput.parse(args);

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
      settings: { technologyLevel: string; supernaturalPresence: string };
      coreConflict: string;
      locationSeeds: Array<{ name: string; concept: string }>;
      npcSeeds: Array<{ name: string; concept: string }>;
      rules?: WorldRulesConfig;
    };

    const stepId = randomUUID();
    const locationSeeds = input.focusOn
      ? worldSeed.locationSeeds.filter(l => input.focusOn!.includes(l.name))
      : worldSeed.locationSeeds;
    const count = input.count || locationSeeds.length;

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "locations",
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
      addManifestStep(manifest, "locations", "locations.json");
      manifest.status = "generating";
      await writeManifest(input.sessionId, manifest);
    }

    // Build rules section from seed (uses defaults if no custom rules)
    const rulesSection = buildRulesPromptSection(worldSeed.rules);

    const systemPrompt = `You are a location designer for tabletop RPGs. Create memorable, explorable locations that serve as backdrops for adventure.

${rulesSection}

### Location Design Guidelines
- Each location needs a clear type (settlement, dungeon, wilderness, landmark, building)
- Include atmospheric details (sights, sounds, smells)
- List notable features players can interact with
- Define connections to other locations (by ID)
- Suggest encounters that might occur here
- Place NPCs where appropriate
- Include optional secrets for discovery

Output valid JSON only.`;

    const userPrompt = `Generate ${count} locations for this world:

World: ${worldSeed.name}
Visual Style: ${worldSeed.aesthetic.visualStyle}
Tone: ${worldSeed.aesthetic.tone}
Core Conflict: ${worldSeed.coreConflict}
Technology Level: ${worldSeed.settings.technologyLevel}
Supernatural Presence: ${worldSeed.settings.supernaturalPresence}

Location seeds to develop:
${locationSeeds.slice(0, count).map((l, i) => `${i + 1}. ${l.name}: ${l.concept}`).join("\n")}

NPCs that might be placed:
${worldSeed.npcSeeds.map(n => `- ${n.name}: ${n.concept}`).join("\n")}

Output a JSON object:
{
  "locations": [
    {
      "id": "location:slug-name",
      "name": "Location Name",
      "description": "2-3 sentences describing the location",
      "type": "settlement|dungeon|wilderness|landmark|building",
      "atmosphere": "Sensory details - what players see, hear, smell",
      "features": ["Notable feature 1", "Notable feature 2", "Notable feature 3"],
      "connections": ["location:other-location-id"],
      "encounters": ["encounter:relevant-encounter-id"],
      "npcs": ["npc:resident-npc-id"],
      "secrets": ["Hidden thing players might discover"],
      "gmNotes": "Tips for running scenes here"
    }
  ]
}

Notes:
- Connections should form a logical network (paths, roads, doors)
- Not all locations need secrets
- Place NPCs where they logically belong

Return ONLY the JSON object, no markdown formatting.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldLocation[]",
      },
      stepId,
      message: `Location generation initiated for ${count} locations. Execute the prompt and call save_generation_result.`,
    };
  },
};

export const locationTools = [generateLocationsTool];
