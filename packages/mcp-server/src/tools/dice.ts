/**
 * Dice tools - rolling dice and tests
 */

import { z } from "zod";
import type { MCPToolEntry, Modifier } from "@rpg-mcp/types";
import { DIFFICULTY } from "@rpg-mcp/types";
import { createRNG, rollDice, resolveTest } from "@rpg-mcp/engine";
import { sessionManager } from "../state/manager.js";

// Input schemas
const RollDiceInput = z.object({
  expression: z.string().describe("Dice expression like '2d6+3', 'd20', '1d8-1'"),
  sessionId: z.string().optional().describe("Session ID to use session RNG (for determinism)"),
});

const RollTestInput = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character performing the test"),
  skill: z.string().optional().describe("Skill to use"),
  ability: z.enum(["STR", "AGI", "WIT", "CON"]).optional().describe("Ability to use"),
  difficulty: z.number().or(z.enum(["EASY", "STANDARD", "HARD", "EXTREME"])).describe("Difficulty (number or level name)"),
  modifiers: z.array(z.object({
    source: z.string(),
    amount: z.number(),
  })).optional().describe("Additional modifiers"),
  advantageSources: z.array(z.string()).optional().describe("Sources granting advantage (e.g., 'flanking', 'high ground')"),
  disadvantageSources: z.array(z.string()).optional().describe("Sources granting disadvantage (e.g., 'darkness', 'wounded')"),
});

/**
 * roll_dice tool - Roll any dice expression
 */
export const rollDiceTool: MCPToolEntry = {
  name: "roll_dice",
  description: "Roll dice using standard notation (e.g., '2d6+3', 'd20', '4d6'). Optionally use session RNG for determinism.",
  inputSchema: {
    type: "object",
    properties: {
      expression: {
        type: "string",
        description: "Dice expression like '2d6+3', 'd20', '1d8-1'",
      },
      sessionId: {
        type: "string",
        description: "Optional session ID to use session RNG for determinism",
      },
    },
    required: ["expression"],
  },
  handler: async (args: unknown) => {
    const input = RollDiceInput.parse(args);

    let rng;
    let session = null;

    if (input.sessionId) {
      session = await sessionManager.get(input.sessionId);
      if (!session) {
        throw new Error(`Session not found: ${input.sessionId}`);
      }
      rng = createRNG(session.rng);
    } else {
      // Use random seed for one-off rolls
      rng = createRNG(Date.now());
    }

    const result = rollDice(input.expression, rng);

    // Update session RNG if used
    if (session) {
      session.rng = rng.getState();
      await sessionManager.save(session);
    }

    return {
      expression: result.expression,
      rolls: result.rolls,
      modifier: result.modifier,
      natural: result.natural,
      total: result.total,
      critical: result.critical,
    };
  },
};

/**
 * roll_test tool - Perform a skill/ability test
 */
export const rollTestTool: MCPToolEntry = {
  name: "roll_test",
  description: "Perform a skill or ability test for a character. Rolls d20 + ability + skill + modifiers vs difficulty. Supports advantage/disadvantage.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: {
        type: "string",
        description: "Session ID",
      },
      characterId: {
        type: "string",
        description: "Character performing the test",
      },
      skill: {
        type: "string",
        description: "Skill to use (optional)",
      },
      ability: {
        type: "string",
        enum: ["STR", "AGI", "WIT", "CON"],
        description: "Ability to use (optional, defaults to skill's ability or WIT)",
      },
      difficulty: {
        oneOf: [
          { type: "number" },
          { type: "string", enum: ["EASY", "STANDARD", "HARD", "EXTREME"] },
        ],
        description: "Difficulty (number or level: EASY=8, STANDARD=12, HARD=16, EXTREME=20)",
      },
      modifiers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            source: { type: "string" },
            amount: { type: "number" },
          },
          required: ["source", "amount"],
        },
        description: "Additional modifiers",
      },
      advantageSources: {
        type: "array",
        items: { type: "string" },
        description: "Sources granting advantage (e.g., 'flanking', 'high ground')",
      },
      disadvantageSources: {
        type: "array",
        items: { type: "string" },
        description: "Sources granting disadvantage (e.g., 'darkness', 'wounded')",
      },
    },
    required: ["sessionId", "characterId", "difficulty"],
  },
  handler: async (args: unknown) => {
    const input = RollTestInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // Resolve difficulty
    let difficulty: number;
    if (typeof input.difficulty === "string") {
      difficulty = DIFFICULTY[input.difficulty];
    } else {
      difficulty = input.difficulty;
    }

    const rng = createRNG(session.rng);

    const result = resolveTest({
      character,
      skill: input.skill,
      ability: input.ability,
      difficulty,
      modifiers: input.modifiers as Modifier[],
      rng,
      advantageSources: input.advantageSources,
      disadvantageSources: input.disadvantageSources,
    });

    // Update session RNG
    session.rng = rng.getState();
    await sessionManager.save(session);

    // Build roll info with advantage details
    const rollInfo: Record<string, unknown> = {
      natural: result.roll.natural,
      total: result.roll.total,
      critical: result.roll.critical,
    };
    if (result.roll.advantage) {
      rollInfo.advantage = {
        bothRolls: result.roll.advantage.bothRolls,
        selected: result.roll.advantage.selected,
      };
    }

    return {
      character: character.name,
      skill: result.skill,
      ability: result.ability,
      difficulty: result.difficulty,
      advantageState: result.advantageState,
      roll: rollInfo,
      modifiers: {
        ability: result.abilityMod,
        skill: result.skillBonus,
        other: result.otherMods,
        total: result.totalMod,
      },
      success: result.success,
      margin: result.margin,
      critical: result.critical,
    };
  },
};

export const diceTools = [rollDiceTool, rollTestTool];
