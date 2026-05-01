/**
 * Update Character Tool (Shared)
 *
 * Update a character's HP, conditions, flags, or gear.
 */

import { z } from "zod";
import { defineSharedTool, type Condition, type Trauma } from "@mythxengine/types";
import { EventTypes } from "../events/channels.js";
import { emitCharacterUpdated, emitTraumaGained } from "../events/emitters.js";

/**
 * Input schema for update_character
 */
/**
 * Coerce string booleans ("true"/"false") to actual booleans.
 */
const coerceBool = z.preprocess(
  (val) => (val === "true" ? true : val === "false" ? false : val),
  z.boolean()
);

/**
 * Coerce addCondition: LLMs sometimes pass JSON strings instead of objects.
 */
const coerceCondition = z.preprocess(
  (val) => (typeof val === "string" ? JSON.parse(val) : val),
  z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    duration: z.union([z.coerce.number(), z.literal("permanent"), z.literal("until_rest")]),
    stackable: coerceBool.optional().default(false),
  })
);

export const UpdateCharacterInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character ID"),
  hp: z.coerce.number().optional().describe("Set current HP"),
  maxHp: z.coerce.number().optional().describe("Set max HP"),
  addCondition: coerceCondition.optional().describe("Add a condition"),
  removeCondition: z.string().optional().describe("Remove condition by ID"),
  addFlag: z.string().optional().describe("Add a flag"),
  removeFlag: z.string().optional().describe("Remove a flag"),
  addWeapon: z
    .string()
    .optional()
    .describe("Add weapon in format 'Name (damage)' e.g. 'Sword (d8)'"),
  removeWeapon: z.string().optional().describe("Remove weapon by name"),
  addGear: z.string().optional().describe("Add gear item"),
  removeGear: z.string().optional().describe("Remove gear item"),
  setArmor: z.string().nullable().optional().describe("Set armor (or null to remove)"),
  addTrauma: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Add permanent trauma (e.g., 'Paranoid')"),
  removeTrauma: z.string().trim().min(1).optional().describe("Remove trauma by name"),
});

export type UpdateCharacterInput = z.infer<typeof UpdateCharacterInputSchema>;

/**
 * Output type for update_character
 */
export interface UpdateCharacterOutput {
  character: string;
  changes: string[];
  currentState: {
    hp: { current: number; max: number };
    conditions: string[];
    trauma: string[];
    flags: string[];
  };
}

/**
 * Update character tool definition
 */
export const updateCharacterTool = defineSharedTool({
  name: "update_character",
  description: "Update a character's HP, conditions, flags, or gear",
  inputSchema: UpdateCharacterInputSchema,
  emits: [EventTypes.CHARACTER_UPDATED, EventTypes.TRAUMA_GAINED],

  handler: async (input, ctx): Promise<UpdateCharacterOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    const changes: string[] = [];

    if (input.hp !== undefined) {
      character.hp.current = Math.max(0, Math.min(input.hp, character.hp.max));
      changes.push(`HP set to ${character.hp.current}`);
    }

    if (input.maxHp !== undefined) {
      character.hp.max = input.maxHp;
      if (character.hp.current > character.hp.max) {
        character.hp.current = character.hp.max;
      }
      changes.push(`Max HP set to ${character.hp.max}`);
    }

    if (input.addCondition) {
      const condition: Condition = {
        ...input.addCondition,
        effects: [],
        stackable: input.addCondition.stackable ?? false,
      };
      const existing = character.conditions.find((c) => c.id === condition.id);
      if (!existing || condition.stackable) {
        character.conditions.push(condition);
        changes.push(`Added condition: ${condition.name}`);
      }
    }

    if (input.removeCondition) {
      const idx = character.conditions.findIndex((c) => c.id === input.removeCondition);
      if (idx >= 0) {
        const removed = character.conditions.splice(idx, 1)[0];
        changes.push(`Removed condition: ${removed.name}`);
      }
    }

    if (input.addFlag) {
      if (!character.flags.includes(input.addFlag)) {
        character.flags.push(input.addFlag);
        changes.push(`Added flag: ${input.addFlag}`);
      }
    }

    if (input.removeFlag) {
      const idx = character.flags.indexOf(input.removeFlag);
      if (idx >= 0) {
        character.flags.splice(idx, 1);
        changes.push(`Removed flag: ${input.removeFlag}`);
      }
    }

    if (input.addWeapon) {
      character.equipment.weapons.push(input.addWeapon);
      changes.push(`Added weapon: ${input.addWeapon}`);
    }

    if (input.removeWeapon) {
      const searchTerm = input.removeWeapon.toLowerCase();
      const idx = character.equipment.weapons.findIndex((w) => {
        const weaponName = w.split("(")[0].trim().toLowerCase();
        return weaponName === searchTerm || w.toLowerCase() === searchTerm;
      });
      if (idx >= 0) {
        const removed = character.equipment.weapons.splice(idx, 1)[0];
        changes.push(`Removed weapon: ${removed}`);
      }
    }

    if (input.setArmor !== undefined) {
      character.equipment.armor = input.setArmor;
      changes.push(input.setArmor ? `Set armor: ${input.setArmor}` : "Removed armor");
    }

    if (input.addGear) {
      character.equipment.gear.push(input.addGear);
      changes.push(`Added gear: ${input.addGear}`);
    }

    if (input.removeGear) {
      const idx = character.equipment.gear.indexOf(input.removeGear);
      if (idx >= 0) {
        character.equipment.gear.splice(idx, 1);
        changes.push(`Removed gear: ${input.removeGear}`);
      }
    }

    if (input.addTrauma) {
      if (!character.trauma) {
        character.trauma = [];
      }
      // Check if trauma with this name already exists
      const existingTrauma = character.trauma.find((t) => t.name === input.addTrauma);
      if (!existingTrauma) {
        const newTrauma: Trauma = {
          id: `trauma-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          name: input.addTrauma,
          description: `Trauma: ${input.addTrauma}`,
          acquiredAt: new Date().toISOString(),
        };
        character.trauma.push(newTrauma);
        changes.push(`Added trauma: ${input.addTrauma}`);

        // Emit trauma gained event
        emitTraumaGained(
          ctx.eventBus,
          input.sessionId,
          {
            characterId: input.characterId,
            characterName: character.name,
            trauma: input.addTrauma,
            totalTraumas: character.trauma.length,
            triggerReason: "manual", // Manual add via update_character tool
          },
          "update_character"
        );
      }
    }

    if (input.removeTrauma) {
      if (character.trauma) {
        const idx = character.trauma.findIndex((t) => t.name === input.removeTrauma);
        if (idx >= 0) {
          character.trauma.splice(idx, 1);
          changes.push(`Removed trauma: ${input.removeTrauma}`);
        }
      }
    }

    await ctx.sessions.save(session);

    // Emit character updated event if changes were made
    if (changes.length > 0) {
      emitCharacterUpdated(
        ctx.eventBus,
        input.sessionId,
        {
          characterId: input.characterId,
          characterName: character.name,
          changes: { updates: changes },
          character: {
            id: input.characterId,
            name: character.name,
            hp: character.hp.current,
            maxHp: character.hp.max,
            conditions: character.conditions.map((c) => c.name),
            isPlayer: Object.values(session.players ?? {}).some(
              (p) => p.characterId === input.characterId
            ),
            stress: character.stress
              ? { current: character.stress.current, max: character.stress.max }
              : undefined,
          },
        },
        "update_character"
      );
    }

    return {
      character: character.name,
      changes,
      currentState: {
        hp: character.hp,
        conditions: character.conditions.map((c) => c.name),
        trauma: (character.trauma ?? []).map((t) => t.name),
        flags: character.flags,
      },
    };
  },
});
