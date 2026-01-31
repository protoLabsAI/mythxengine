/**
 * Create Character Tool (Shared)
 *
 * Create a new character in the session.
 */

import { z } from "zod";
import {
  defineSharedTool,
  type Character,
  createDefaultAbilities,
  createEmptyPsychology,
} from "@rpg-mcp/types";

/**
 * Input schema for create_character
 */
export const CreateCharacterInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  id: z.string().describe("Unique character ID"),
  name: z.string().describe("Character name"),
  archetypeId: z.string().optional().default("custom").describe("Archetype ID (optional)"),
  abilities: z
    .object({
      STR: z.number().min(-3).max(3),
      AGI: z.number().min(-3).max(3),
      WIT: z.number().min(-3).max(3),
      CON: z.number().min(-3).max(3),
    })
    .optional()
    .describe("Ability modifiers (-3 to +3)"),
  hp: z.number().positive().optional().default(10).describe("Starting HP"),
  background: z.string().optional().default("").describe("Character background"),
  personality: z.array(z.string()).optional().default([]).describe("Personality traits"),
  weapons: z
    .array(z.string())
    .optional()
    .default([])
    .describe("Weapons in format 'Name (damage)' e.g. 'Sword (d8)'"),
  armor: z.string().nullable().optional().default(null).describe("Armor name"),
  gear: z.array(z.string()).optional().default([]).describe("Other equipment"),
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
    abilities: {
      STR: number;
      AGI: number;
      WIT: number;
      CON: number;
    };
    hp: { current: number; max: number };
    equipment: {
      weapons: string[];
      armor: string | null;
      gear: string[];
    };
  };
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

    if (session.characters[input.id]) {
      throw new Error(`Character already exists: ${input.id}`);
    }

    const character: Character = {
      id: input.id,
      name: input.name,
      archetypeId: input.archetypeId || "custom",
      abilities: input.abilities || createDefaultAbilities(),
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
    };

    session.characters[input.id] = character;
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
