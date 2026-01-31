/**
 * Monster Generation Tool
 *
 * Generates monsters based on the world seed.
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
import { buildRulesPromptSection, buildMonsterHPGuidelines } from "./rules-prompt.js";

const GenerateMonstersInput = z.object({
  sessionId: z.string(),
  count: z.number().min(1).max(20).optional().describe("Number of monsters to generate"),
  threatTiers: z.array(z.enum(["minion", "standard", "elite", "boss"])).optional().describe("Filter by threat tiers"),
  focusOn: z.array(z.string()).optional().describe("Specific monster seeds to focus on (by name)"),
});

/**
 * generate_monsters tool
 */
export const generateMonstersTool: MCPToolEntry = {
  name: "generate_monsters",
  description: "Generate monsters based on the world seed. Returns a prompt for LLM execution.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      count: { type: "number", description: "Number of monsters to generate" },
      threatTiers: {
        type: "array",
        items: { type: "string", enum: ["minion", "standard", "elite", "boss"] },
        description: "Filter by threat tiers"
      },
      focusOn: { type: "array", items: { type: "string" }, description: "Specific monster seeds to focus on" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateMonstersInput.parse(args);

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
      settings: { lethality: string; magicLevel: string; supernaturalPresence: string };
      coreConflict: string;
      monsterSeeds: Array<{ name: string; concept: string; threat: string }>;
      rules?: WorldRulesConfig;
    };

    const stepId = randomUUID();

    // Filter monster seeds
    let monsterSeeds = worldSeed.monsterSeeds;
    if (input.focusOn) {
      monsterSeeds = monsterSeeds.filter(m => input.focusOn!.includes(m.name));
    }
    if (input.threatTiers) {
      monsterSeeds = monsterSeeds.filter(m => input.threatTiers!.includes(m.threat as "minion" | "standard" | "elite" | "boss"));
    }
    const count = input.count || monsterSeeds.length;

    // Record the generation step
    session.generation.history.push({
      id: stepId,
      type: "monsters",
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
      addManifestStep(manifest, "monsters", "monsters.json");
      manifest.status = "generating";
      await writeManifest(input.sessionId, manifest);
    }

    // Build rules section from seed (uses defaults if no custom rules)
    const rulesSection = buildRulesPromptSection(worldSeed.rules);
    const monsterHPGuidelines = buildMonsterHPGuidelines(worldSeed.rules);

    const systemPrompt = `You are a monster designer for tabletop RPGs. Create dangerous, memorable creatures that challenge players and fit the world's tone.

${rulesSection}

${monsterHPGuidelines}

Design Guidelines:
- Armor: 0-1 for most, 2-3 for heavily armored
- Each monster needs 1-3 attacks with damage dice (d4, d6, d8, d10, d12)
- Include morale, tactics, lore, and narrative text
- Special abilities should be interesting but not overwhelming

Morale Rules:
- threshold MUST be 1-10 (never 0). Lower = more likely to flee.
- For fearless/undead monsters, use checkWhen: "never" (NOT threshold: 0)
- For cowardly monsters, use low threshold (1-3) with checkWhen: "firstHit"
- For brave monsters, use high threshold (8-10) with checkWhen: "belowHalfHP"

Output valid JSON only.`;

    const userPrompt = `Generate ${count} monsters for this world:

World: ${worldSeed.name}
Tone: ${worldSeed.aesthetic.tone}
Themes: ${worldSeed.aesthetic.themes.join(", ")}
Visual Style: ${worldSeed.aesthetic.visualStyle}
Core Conflict: ${worldSeed.coreConflict}
Lethality: ${worldSeed.settings.lethality}
Supernatural Presence: ${worldSeed.settings.supernaturalPresence}

Monster seeds to develop:
${monsterSeeds.slice(0, count).map((m, i) => `${i + 1}. ${m.name} (${m.threat}): ${m.concept}`).join("\n")}

Output a JSON object:
{
  "monsters": [
    {
      "id": "monster:slug-name",
      "name": "Monster Name",
      "description": "Physical description",
      "hp": 10,
      "armor": 0,
      "abilities": { "STR": 0, "AGI": 0, "WIT": -2, "CON": 0 },
      "threat": "minion|standard|elite|boss",
      "attacks": [
        {
          "name": "Attack Name",
          "ability": "STR|AGI|WIT|CON",
          "damage": "d6",
          "properties": ["optional", "tags"],
          "flavor": "Narrative description of the attack"
        }
      ],
      "specialAbilities": ["Description of special ability"],
      "morale": {
        "threshold": 5,  // MUST be 1-10, never 0. For fearless monsters use checkWhen: "never"
        "checkWhen": "belowHalfHP|allyDies|firstHit|never",  // Use "never" for fearless/undead
        "fleesBelowHP": 3  // Optional: auto-flee at this HP
      },
      "tactics": {
        "preferredRange": "melee|ranged|any",
        "targetPriority": "weakest|strongest|nearest|random",
        "specialBehavior": "Optional tactical notes"
      },
      "lore": "World lore about this creature",
      "encounterText": "Narrative text when first encountered",
      "deathText": "Narrative text when defeated"
    }
  ]
}

Return ONLY the JSON object, no markdown formatting.`;

    return {
      prompt: {
        system: systemPrompt,
        user: userPrompt,
        outputSchemaName: "WorldMonster[]",
      },
      stepId,
      message: `Monster generation initiated for ${count} monsters. Execute the prompt and call save_generation_result.`,
    };
  },
};

export const monsterTools = [generateMonstersTool];
