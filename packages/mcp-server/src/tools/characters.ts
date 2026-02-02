/**
 * Character tools - CRUD operations for characters
 */

import { z } from "zod";
import type { MCPToolEntry, Character, Condition } from "@rpg-mcp/types";
import { createDefaultAbilities, createEmptyPsychology } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const CreateCharacterInput = z.object({
  sessionId: z.string(),
  id: z.string(),
  name: z.string(),
  archetypeId: z.string().optional().default("custom"),
  abilities: z.object({
    STR: z.number().min(-5).max(5),
    AGI: z.number().min(-5).max(5),
    WIT: z.number().min(-5).max(5),
    CON: z.number().min(-5).max(5),
  }).optional(),
  hp: z.number().positive().optional().default(10),
  background: z.string().optional().default(""),
  personality: z.array(z.string()).optional().default([]),
  weapons: z.array(z.string()).optional().default([]),
  armor: z.string().nullable().optional().default(null),
  gear: z.array(z.string()).optional().default([]),
});

const GetCharacterInput = z.object({
  sessionId: z.string(),
  characterId: z.string(),
});

const UpdateCharacterInput = z.object({
  sessionId: z.string(),
  characterId: z.string(),
  hp: z.number().optional(),
  maxHp: z.number().optional(),
  addCondition: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    duration: z.union([z.number(), z.literal("permanent"), z.literal("until_rest")]),
    stackable: z.boolean().optional().default(false),
  }).optional(),
  removeCondition: z.string().optional(),
  addFlag: z.string().optional(),
  removeFlag: z.string().optional(),
  addWeapon: z.string().optional(),
  removeWeapon: z.string().optional(),
  addGear: z.string().optional(),
  removeGear: z.string().optional(),
  setArmor: z.string().nullable().optional(),
});

const ListCharactersInput = z.object({
  sessionId: z.string(),
});

const DeleteCharacterInput = z.object({
  sessionId: z.string(),
  characterId: z.string(),
});

/**
 * create_character tool
 */
export const createCharacterTool: MCPToolEntry = {
  name: "create_character",
  description: "Create a new character in the session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      id: { type: "string", description: "Unique character ID" },
      name: { type: "string", description: "Character name" },
      archetypeId: { type: "string", description: "Archetype ID (optional)" },
      abilities: {
        type: "object",
        properties: {
          STR: { type: "integer", minimum: -5, maximum: 5 },
          AGI: { type: "integer", minimum: -5, maximum: 5 },
          WIT: { type: "integer", minimum: -5, maximum: 5 },
          CON: { type: "integer", minimum: -5, maximum: 5 },
        },
        description: "Ability modifiers (-5 to +5)",
      },
      hp: { type: "number", minimum: 1, description: "Starting HP" },
      background: { type: "string", description: "Character background" },
      personality: { type: "array", items: { type: "string" }, description: "Personality traits" },
      weapons: { type: "array", items: { type: "string" }, description: "Weapons in format 'Name (damage)' e.g. 'Sword (d8)'" },
      armor: { type: "string", nullable: true, description: "Armor name" },
      gear: { type: "array", items: { type: "string" }, description: "Other equipment" },
    },
    required: ["sessionId", "id", "name"],
  },
  handler: async (args: unknown) => {
    const input = CreateCharacterInput.parse(args);

    const session = await sessionManager.getOrCreate(input.sessionId);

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
    await sessionManager.save(session);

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
};

/**
 * get_character tool
 */
export const getCharacterTool: MCPToolEntry = {
  name: "get_character",
  description: "Get a character's full details",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      characterId: { type: "string", description: "Character ID" },
    },
    required: ["sessionId", "characterId"],
  },
  handler: async (args: unknown) => {
    const input = GetCharacterInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    return character;
  },
};

/**
 * update_character tool
 */
export const updateCharacterTool: MCPToolEntry = {
  name: "update_character",
  description: "Update a character's HP, conditions, flags, or gear",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      characterId: { type: "string", description: "Character ID" },
      hp: { type: "number", description: "Set current HP" },
      maxHp: { type: "number", description: "Set max HP" },
      addCondition: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          description: { type: "string" },
          duration: { oneOf: [{ type: "number" }, { type: "string", enum: ["permanent", "until_rest"] }] },
          stackable: { type: "boolean" },
        },
        required: ["id", "name", "description", "duration"],
        description: "Add a condition",
      },
      removeCondition: { type: "string", description: "Remove condition by ID" },
      addFlag: { type: "string", description: "Add a flag" },
      removeFlag: { type: "string", description: "Remove a flag" },
      addWeapon: { type: "string", description: "Add weapon in format 'Name (damage)' e.g. 'Sword (d8)'" },
      removeWeapon: { type: "string", description: "Remove weapon by name" },
      addGear: { type: "string", description: "Add gear item" },
      removeGear: { type: "string", description: "Remove gear item" },
      setArmor: { type: "string", nullable: true, description: "Set armor (or null to remove)" },
    },
    required: ["sessionId", "characterId"],
  },
  handler: async (args: unknown) => {
    const input = UpdateCharacterInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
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
      // Use exact case-insensitive match to avoid removing wrong weapons
      // (e.g., "Sword" should not match "Longsword")
      const searchTerm = input.removeWeapon.toLowerCase();
      const idx = character.equipment.weapons.findIndex(w => {
        // Extract weapon name (before any parenthetical damage notation)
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

    await sessionManager.save(session);

    return {
      character: character.name,
      changes,
      currentState: {
        hp: character.hp,
        conditions: character.conditions.map((c) => c.name),
        flags: character.flags,
      },
    };
  },
};

/**
 * list_characters tool
 */
export const listCharactersTool: MCPToolEntry = {
  name: "list_characters",
  description: "List all characters in a session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = ListCharactersInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const characters = Object.values(session.characters).map((c) => ({
      id: c.id,
      name: c.name,
      hp: c.hp,
      conditions: c.conditions.map((cond) => cond.name),
    }));

    return {
      sessionId: input.sessionId,
      count: characters.length,
      characters,
    };
  },
};

/**
 * delete_character tool
 */
export const deleteCharacterTool: MCPToolEntry = {
  name: "delete_character",
  description: "Delete a character from the session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      characterId: { type: "string", description: "Character ID to delete" },
    },
    required: ["sessionId", "characterId"],
  },
  handler: async (args: unknown) => {
    const input = DeleteCharacterInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    delete session.characters[input.characterId];
    await sessionManager.save(session);

    return {
      message: `Character '${character.name}' deleted`,
      characterId: input.characterId,
    };
  },
};

export const characterTools = [
  createCharacterTool,
  getCharacterTool,
  updateCharacterTool,
  listCharactersTool,
  deleteCharacterTool,
];
