/**
 * Archetype Generation Tool
 *
 * Generates playable character archetypes based on the world seed.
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
import { buildRulesPromptSection, buildHPGuidelines } from "./rules-prompt.js";

const GenerateArchetypesInput = z.object({
  sessionId: z.string(),
  count: z.number().min(1).max(10).optional().describe("Number of archetypes to generate (default: from world seed)"),
  focusOn: z.array(z.string()).optional().describe("Specific archetype seeds to focus on (by name)"),
});

/**
 * generate_archetypes tool
 */
export const generateArchetypesTool: MCPToolEntry = {
  name: "generate_archetypes",
  description: "Generate playable character archetypes based on the world seed. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      count: { type: "number", description: "Number of archetypes to generate (default: from world seed)" },
      focusOn: { type: "array", items: { type: "string" }, description: "Specific archetype seeds to focus on (by name)" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateArchetypesInput.parse(args);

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
      coreConflict: string;
      archetypeSeeds: Array<{ name: string; concept: string }>;
      rules?: WorldRulesConfig;
    };

    const stepId = randomUUID();
    const archetypeSeeds = input.focusOn
      ? worldSeed.archetypeSeeds.filter(a => input.focusOn!.includes(a.name))
      : worldSeed.archetypeSeeds;
    const count = input.count || archetypeSeeds.length;

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "archetypes",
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
      addManifestStep(manifest, "archetypes", "archetypes.json");
      manifest.status = "generating";
      await writeManifest(input.sessionId, manifest);
    }

    // Build rules section from seed (uses defaults if no custom rules)
    const rulesSection = buildRulesPromptSection(worldSeed.rules);
    const hpGuidelines = buildHPGuidelines(worldSeed.rules);

    const systemPrompt = `You are a character archetype designer for tabletop RPGs. Create compelling, balanced archetypes that fit the world's tone and offer distinct playstyles.

${rulesSection}

${hpGuidelines}

Design Guidelines:
- Ability modifiers should sum to approximately +2 total
- Each archetype needs 2 unique features
- Starting items should be 3-5 thematic items (reference by ID like "item:weapon-name")
- Playstyle guidance should help players understand the archetype's role

Output valid JSON only.`;

    const userPrompt = `Generate ${count} playable character archetypes for this world:

World: ${worldSeed.name}
Tagline: ${worldSeed.tagline}
Tone: ${worldSeed.aesthetic.tone}
Themes: ${worldSeed.aesthetic.themes.join(", ")}
Core Conflict: ${worldSeed.coreConflict}
Lethality: ${worldSeed.settings.lethality}
Magic Level: ${worldSeed.settings.magicLevel}

Archetype seeds to develop:
${archetypeSeeds.map((a, i) => `${i + 1}. ${a.name}: ${a.concept}`).join("\n")}

Output a JSON object:
{
  "archetypes": [
    {
      "id": "archetype:slug-name",
      "name": "Archetype Name",
      "tagline": "Short hook",
      "description": "2-3 sentences describing the archetype",
      "starting": {
        "abilities": { "STR": 0, "AGI": 0, "WIT": 0, "CON": 0 },
        "hp": 10,
        "maxHp": 10
      },
      "startingItems": ["item:weapon-id", "item:armor-id", "item:gear-id"],
      "features": [
        { "id": "feature:feature-id", "name": "Feature Name", "description": "What it does" }
      ],
      "playstyle": "How to play this archetype effectively",
      "background": "Lore and backstory for this archetype",
      "flavor": "Evocative one-liner"
    }
  ]
}

Return ONLY the JSON object, no markdown formatting.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldArchetype[]",
      },
      stepId,
      message: `Archetype generation initiated for ${count} archetypes. Execute the prompt and call save_generation_result.`,
    };
  },
};

export const archetypeTools = [generateArchetypesTool];
