/**
 * World Seed Generation Tool
 *
 * Creates the foundation for a new world from a campaign seed prompt.
 */

import { z } from "zod";
import { randomUUID } from "crypto";
import type { MCPToolEntry } from "@rpg-mcp/types";
import { createEmptyGenerationSession } from "@rpg-mcp/types";
import {
  sessionManager,
  ensureGenerationDir,
  writeManifest,
  createManifest,
  addManifestStep,
} from "../../state/manager.js";
import { buildRulesPromptSection } from "./rules-prompt.js";

const GenerateWorldSeedInput = z.object({
  sessionId: z.string(),
  campaignSeed: z.string().describe("The creative prompt for world generation (e.g., 'noir detective in a steampunk city')"),
  tier: z.enum(["small", "medium", "large"]).optional().default("medium").describe("World size: small (3 archetypes, 4 locations), medium (4 archetypes, 6 locations), large (6 archetypes, 10 locations)"),
  settings: z.object({
    lethality: z.enum(["low", "medium", "high", "brutal"]).optional(),
    magicLevel: z.enum(["none", "rare", "common", "high"]).optional(),
    technologyLevel: z.enum(["primitive", "medieval", "renaissance", "industrial", "modern", "futuristic"]).optional(),
    supernaturalPresence: z.enum(["subtle", "common", "pervasive"]).optional(),
  }).optional(),
  /** Optional rules configuration for genre-specific mechanics */
  rulesConfig: z.any().optional().describe("Optional rules configuration for custom abilities, mechanics, or tests"),
});

/**
 * generate_world_seed tool
 */
export const generateWorldSeedTool: MCPToolEntry = {
  name: "generate_world_seed",
  description: "Create the foundation for a new world from a campaign seed prompt. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      campaignSeed: { type: "string", description: "Creative prompt for world generation (e.g., 'noir detective in a steampunk city')" },
      tier: {
        type: "string",
        enum: ["small", "medium", "large"],
        description: "World size: small (3 archetypes, 4 locations), medium (4 archetypes, 6 locations), large (6 archetypes, 10 locations)"
      },
      settings: {
        type: "object",
        properties: {
          lethality: { type: "string", enum: ["low", "medium", "high", "brutal"] },
          magicLevel: { type: "string", enum: ["none", "rare", "common", "high"] },
          technologyLevel: { type: "string", enum: ["primitive", "medieval", "renaissance", "industrial", "modern", "futuristic"] },
          supernaturalPresence: { type: "string", enum: ["subtle", "common", "pervasive"] },
        },
        description: "Optional world settings overrides"
      },
      rulesConfig: {
        type: "object",
        description: "Optional rules configuration for custom abilities, mechanics, or tests (e.g., Mothership-style panic checks)",
      },
    },
    required: ["sessionId", "campaignSeed"],
  },
  handler: async (args: unknown) => {
    const input = GenerateWorldSeedInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Initialize generation session if not present
    if (!session.generation) {
      session.generation = createEmptyGenerationSession();
    }

    // Check if already seeded
    if (session.generation.worldSeed) {
      throw new Error("World already seeded. Create a new session to generate a different world.");
    }

    const stepId = randomUUID();
    const tier = input.tier || "medium";
    const tierCounts = {
      small: { archetypes: 3, locations: 4, npcs: 3, monsters: 6 },
      medium: { archetypes: 4, locations: 6, npcs: 5, monsters: 10 },
      large: { archetypes: 6, locations: 10, npcs: 8, monsters: 15 },
    };
    const counts = tierCounts[tier];

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "seed",
      startedAt: new Date().toISOString(),
      completedAt: null,
      status: "in_progress",
      generatedIds: [],
    });
    session.generation.status = "seeding";
    await sessionManager.save(session);

    // Create generation directory and initial manifest
    await ensureGenerationDir(input.sessionId);
    const manifest = createManifest(
      input.sessionId,
      input.campaignSeed,
      tier,
      input.settings,
      input.rulesConfig
    );
    addManifestStep(manifest, "seed", "seed.json");
    await writeManifest(input.sessionId, manifest);

    // Build the rules section for the prompt
    const rulesSection = buildRulesPromptSection(input.rulesConfig);

    // Build the system prompt
    const systemPrompt = `You are a world-building expert for tabletop RPGs. You create compelling, internally consistent worlds that are immediately playable.

Your output must be valid JSON matching the WorldSeed schema. Focus on:
- Creating a unique, evocative world concept
- Establishing clear aesthetic and tonal guidelines
- Seeding interesting archetypes, locations, NPCs, and monsters
- Ensuring the core conflict drives gameplay

${rulesSection}`;

    // Build the user prompt
    const settingsOverrides = input.settings ? `

The user has specified these settings:
${input.settings.lethality ? `- Lethality: ${input.settings.lethality}` : ""}
${input.settings.magicLevel ? `- Magic Level: ${input.settings.magicLevel}` : ""}
${input.settings.technologyLevel ? `- Technology Level: ${input.settings.technologyLevel}` : ""}
${input.settings.supernaturalPresence ? `- Supernatural Presence: ${input.settings.supernaturalPresence}` : ""}
` : "";

    // Rules config JSON for inclusion in output (if provided)
    const rulesConfigJson = input.rulesConfig
      ? `\n  "rules": ${JSON.stringify(input.rulesConfig)},`
      : "";

    const userPrompt = `Create a world seed for this campaign concept:

<campaign_seed>
${input.campaignSeed}
</campaign_seed>

World size tier: ${input.tier || "medium"}
- ${counts.archetypes} archetype seeds (name + brief concept)
- ${counts.locations} location seeds (name + brief concept)
- ${counts.npcs} NPC seeds (name + brief concept)
- ${counts.monsters} monster seeds (name + concept + threat tier)
${settingsOverrides}
Output a JSON object with this structure:
{
  "id": "world-id-slug",
  "name": "World Name",
  "tagline": "One-line hook",
  "campaignSeed": "${input.campaignSeed}",
  "aesthetic": {
    "visualStyle": "Visual description",
    "tone": "Emotional tone",
    "themes": ["theme1", "theme2"],
    "inspirations": ["inspiration1", "inspiration2"]
  },
  "settings": {
    "lethality": "low|medium|high|brutal",
    "magicLevel": "none|rare|common|high",
    "technologyLevel": "primitive|medieval|renaissance|industrial|modern|futuristic",
    "supernaturalPresence": "subtle|common|pervasive"
  },${rulesConfigJson}
  "coreConflict": "Description of the central conflict",
  "archetypeSeeds": [{"name": "Name", "concept": "Brief concept"}],
  "locationSeeds": [{"name": "Name", "concept": "Brief concept"}],
  "npcSeeds": [{"name": "Name", "concept": "Brief concept"}],
  "monsterSeeds": [{"name": "Name", "concept": "Brief concept", "threat": "minion|standard|elite|boss"}],
  "createdAt": "${new Date().toISOString()}"
}

Return ONLY the JSON object, no markdown formatting or explanation.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldSeed",
      },
      stepId,
      message: `World seed generation initiated for: "${input.campaignSeed}". Execute the prompt with an LLM and call save_generation_result with the output.`,
    };
  },
};

export const seedTools = [generateWorldSeedTool];
