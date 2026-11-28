/**
 * Create Character Tool (Shared)
 *
 * Create a new character in the session.
 */

import { z } from "zod";
import {
  defineSharedTool,
  type Abilities,
  type Character,
  createDefaultAbilitiesRecord,
  createEmptyPsychology,
  createStressTracker,
} from "@mythxengine/types";
import { checkAbilityScores, normalizeAbilityScores, type RulesContext } from "@mythxengine/engine";
import { slugify } from "../generation/manifest-helpers.js";

/**
 * Input schema for create_character
 */
/**
 * Coerce string booleans ("true"/"false") to actual booleans.
 */
const coerceBool = z.preprocess(
  (val) => (val === "true" ? true : val === "false" ? false : val),
  z.boolean()
);

export const CreateCharacterInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  id: z
    .string()
    .optional()
    .describe("Unique character ID (auto-generated from the name when omitted)"),
  name: z.string().describe("Character name"),
  archetypeId: z.string().optional().default("custom").describe("Archetype ID (optional)"),
  abilities: z
    .record(z.string().min(1), z.coerce.number().int())
    .optional()
    .describe(
      "Ability scores keyed by ability id. Must cover every ability the session's world defines, each within its range (the default world: STR, AGI, WIT, CON, each -5..+5). Omit to start at the world's defaults."
    ),
  hp: z.coerce.number().int().positive().optional().default(10).describe("Starting HP"),
  background: z.string().optional().default("").describe("Character background"),
  personality: z.array(z.string()).optional().default([]).describe("Personality traits"),
  weapons: z
    .array(z.string())
    .optional()
    .default([])
    .describe("Weapons in format 'Name (damage)' e.g. 'Sword (d8)'"),
  armor: z.string().nullable().optional().default(null).describe("Armor name"),
  gear: z.array(z.string()).optional().default([]).describe("Other equipment"),
  initializeStress: coerceBool
    .optional()
    .default(false)
    .describe(
      "Start a stress tracker (from the world's stressConfig). Always on in worlds where stress is a penalty."
    ),
  maxStress: z.coerce
    .number()
    .int()
    .positive()
    .optional()
    .describe("Maximum stress, overriding the world's (default 9)"),
  maxWounds: z.coerce
    .number()
    .int()
    .positive()
    .optional()
    .describe("Max Wounds, in worlds with Health and Wounds (the world's maxWounds otherwise)"),
});

export type CreateCharacterInput = z.infer<typeof CreateCharacterInputSchema>;

/**
 * Output type for create_character
 */
export interface CreateCharacterOutput {
  message: string;
  character: {
    id: string;
    name: string;
    abilities: Abilities;
    hp: { current: number; max: number };
    equipment: {
      weapons: string[];
      armor: string | null;
      gear: string[];
    };
  };
}

/**
 * Slug a display name into a character id, suffixing -2, -3, … on
 * collision so agents can omit ids entirely. Same pattern as add_npc.
 */
function generateCharacterId(name: string, existingIds: string[]): string {
  const base = slugify(name) || `character-${existingIds.length + 1}`;
  let id = base;
  let suffix = 2;
  while (existingIds.includes(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

/**
 * Create character tool definition
 */
export const createCharacterTool = defineSharedTool({
  name: "create_character",
  description: "Create a new character in the session",
  inputSchema: CreateCharacterInputSchema,

  handler: async (input, ctx): Promise<CreateCharacterOutput> => {
    const session = await ctx.sessions.getOrCreate(input.sessionId);

    const id = input.id ?? generateCharacterId(input.name, Object.keys(session.characters));
    if (session.characters[id]) {
      throw new Error(`Character already exists: ${id}`);
    }

    // Abilities come from the session's world: explicit scores must fit its
    // ability set; without them the character starts at its defaults.
    // Stress starts from the world's stressConfig; a world where stress is
    // a penalty tracks it for every character. Worlds with Health and
    // Wounds start every character's Wounds.
    const rules = (await ctx.getRules(session)) as RulesContext;
    const abilities = input.abilities && normalizeAbilityScores(rules, input.abilities);
    if (abilities) {
      const problems = checkAbilityScores(rules, abilities);
      if (problems.length > 0) {
        throw new Error(`Invalid abilities for ${input.name}: ${problems.join("; ")}.`);
      }
    }
    const stressConfig = rules.rules.mechanics.stressConfig;
    const tracksStress = input.initializeStress || stressConfig.model === "penalty";
    const health = rules.rules.mechanics.health;

    const character: Character = {
      id,
      name: input.name,
      archetypeId: input.archetypeId || "custom",
      abilities: abilities || createDefaultAbilitiesRecord(rules.rules.abilities),
      hp: { current: input.hp, max: input.hp },
      skills: [],
      specialAbilities: [],
      equipment: {
        weapons: input.weapons,
        armor: input.armor,
        gear: input.gear,
      },
      conditions: [],
      flags: [],
      personality: input.personality,
      background: input.background,
      psychology: createEmptyPsychology(),
      ...(tracksStress && {
        stress: createStressTracker({
          ...stressConfig,
          ...(input.maxStress !== undefined && { maxStress: input.maxStress }),
        }),
      }),
      ...(health.model === "health_wounds" && {
        wounds: { current: 0, max: input.maxWounds ?? health.maxWounds },
      }),
    };

    session.characters[id] = character;
    await ctx.sessions.save(session);

    return {
      message: `Character '${input.name}' created`,
      character: {
        id: character.id,
        name: character.name,
        abilities: character.abilities,
        hp: character.hp,
        equipment: character.equipment,
      },
    };
  },
});
