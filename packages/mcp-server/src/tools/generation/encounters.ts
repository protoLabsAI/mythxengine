/**
 * Encounter Generation Tool
 *
 * Generates encounters based on the world seed.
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

const GenerateEncountersInput = z.object({
  sessionId: z.string(),
  count: z.number().min(1).max(30).optional().default(12).describe("Number of encounters to generate"),
  types: z.array(z.enum(["combat", "event", "social"])).optional().describe("Encounter types to include"),
});

/**
 * generate_encounters tool
 */
export const generateEncountersTool: MCPToolEntry = {
  name: "generate_encounters",
  description: "Generate encounters based on the world seed. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      count: { type: "number", description: "Number of encounters to generate (default: 12)" },
      types: {
        type: "array",
        items: { type: "string", enum: ["combat", "event", "social"] },
        description: "Encounter types to include"
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateEncountersInput.parse(args);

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
      settings: { lethality: string; supernaturalPresence: string };
      coreConflict: string;
      locationSeeds: Array<{ name: string; concept: string }>;
      monsterSeeds: Array<{ name: string; concept: string; threat: string }>;
      npcSeeds: Array<{ name: string; concept: string }>;
      rules?: WorldRulesConfig;
    };

    const stepId = randomUUID();
    const count = input.count || 12;
    const types = input.types || ["combat", "event", "social"];

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "encounters",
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
      addManifestStep(manifest, "encounters", "encounters.json");
      manifest.status = "generating";
      await writeManifest(input.sessionId, manifest);
    }

    // Build rules section from seed (uses defaults if no custom rules)
    const rulesSection = buildRulesPromptSection(worldSeed.rules);

    const systemPrompt = `You are an encounter designer for tabletop RPGs. Create varied, engaging encounters that challenge players in different ways.

${rulesSection}

### Encounter Types
- Combat: Fights with monsters, enemies, or environmental hazards
- Event: Skill challenges, puzzles, traps, or environmental obstacles
- Social: Negotiations, interrogations, persuasion, or roleplay scenarios

### Encounter Design Guidelines
- Combat encounters reference monsters by ID (monster:slug-name)
- Social encounters reference NPCs by ID (npc:slug-name)
- Event encounters have choices with skill tests (use abilities and difficulties from rules above)
- Include GM guidance and multiple possible outcomes

Output valid JSON only.`;

    // Calculate distribution
    const distribution: Record<string, number> = {};
    const perType = Math.floor(count / types.length);
    const remainder = count % types.length;
    types.forEach((type, i) => {
      distribution[type] = perType + (i < remainder ? 1 : 0);
    });

    const userPrompt = `Generate ${count} encounters for this world:

World: ${worldSeed.name}
Tone: ${worldSeed.aesthetic.tone}
Core Conflict: ${worldSeed.coreConflict}
Lethality: ${worldSeed.settings.lethality}
Supernatural Presence: ${worldSeed.settings.supernaturalPresence}

Locations where encounters might occur:
${worldSeed.locationSeeds.map(l => `- ${l.name}: ${l.concept}`).join("\n")}

Monsters available:
${worldSeed.monsterSeeds.map(m => `- ${m.name} (${m.threat}): ${m.concept}`).join("\n")}

NPCs available:
${worldSeed.npcSeeds.map(n => `- ${n.name}: ${n.concept}`).join("\n")}

Encounter distribution:
${Object.entries(distribution).map(([type, n]) => `- ${type}: ${n} encounters`).join("\n")}

Output a JSON object:
{
  "encounters": [
    {
      "id": "encounter:slug-name",
      "name": "Encounter Name",
      "type": "combat|event|social",
      "description": "What this encounter is about",
      "text": "Narrative text when encounter begins (read-aloud)",
      "gmGuidance": "Tips for running this encounter",
      "outcomes": ["Possible outcome 1", "Possible outcome 2", "Possible outcome 3"],
      "combat": {
        "monsters": [
          { "monsterId": "monster:slug-name", "count": 2 }
        ],
        "surprise": "none|enemies|party",
        "environment": {
          "lighting": "bright|dim|dark",
          "terrain": "open|cramped|hazardous",
          "hazards": ["optional hazard descriptions"]
        }
      },
      "event": {
        "choices": [
          {
            "text": "Choice description",
            "test": { "ability": "STR|AGI|WIT|CON", "difficulty": 12 },
            "successOutcome": "What happens on success",
            "failureOutcome": "What happens on failure"
          }
        ]
      },
      "social": {
        "npcIds": ["npc:slug-name"],
        "initialAttitude": "hostile|unfriendly|neutral|friendly|allied",
        "negotiable": true
      }
    }
  ]
}

Notes:
- Include combat object only for combat encounters
- Include event object only for event encounters
- Include social object only for social encounters

Return ONLY the JSON object, no markdown formatting.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldEncounter[]",
      },
      stepId,
      message: `Encounter generation initiated for ${count} encounters. Execute the prompt and call save_generation_result.`,
    };
  },
};

export const encounterTools = [generateEncountersTool];
