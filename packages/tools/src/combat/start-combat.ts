/**
 * Start Combat Tool (Shared)
 *
 * Initialize combat with characters and enemies.
 */

import { z } from "zod";
import { defineSharedTool, createDefaultAbilities } from "@mythxengine/types";
import { parseWeaponString, getWeaponParseOptions, type RulesContext } from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitCombatEvent } from "../events/emitters.js";
import { getCombatant } from "./helpers.js";

/**
 * Inline enemy definition for start_combat.
 * Creates enemies on the fly without requiring pre-creation.
 */
const InlineEnemySchema = z.object({
  id: z.string().describe("Unique enemy ID (e.g., 'goblin-1')"),
  name: z.string().describe("Enemy display name"),
  hp: z.coerce.number().positive().describe("Hit points"),
  armor: z.coerce.number().min(0).optional().default(0).describe("Armor/damage reduction"),
  abilities: z
    .object({
      STR: z.coerce.number(),
      AGI: z.coerce.number(),
      WIT: z.coerce.number(),
      CON: z.coerce.number(),
    })
    .optional()
    .describe("Ability modifiers"),
  attacks: z
    .array(z.string())
    .optional()
    .default([])
    .describe("Attack descriptions in format 'Name (damage)'"),
});

/**
 * Input schema for start_combat
 */
export const StartCombatInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterIds: z.array(z.string()).describe("Character IDs participating in combat"),
  enemyIds: z
    .array(z.string())
    .optional()
    .default([])
    .describe("IDs of enemies already in the session"),
  enemies: z
    .array(InlineEnemySchema)
    .optional()
    .default([])
    .describe(
      "Inline enemy definitions — creates enemies automatically. Use this instead of pre-creating enemies with create_character."
    ),
});

export type StartCombatInput = z.infer<typeof StartCombatInputSchema>;

/**
 * Output type for start_combat
 */
export interface StartCombatOutput {
  message: string;
  combatants: {
    characters: string[];
    enemies: string[];
  };
  hint: string;
}

/**
 * Start combat tool definition
 */
export const startCombatTool = defineSharedTool({
  name: "start_combat",
  description: "Initialize combat with characters and enemies",
  inputSchema: StartCombatInputSchema,
  emits: [EventTypes.COMBAT_STARTED],

  handler: async (input, ctx): Promise<StartCombatOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (session.combat?.active) {
      throw new Error("Combat is already active. End current combat first.");
    }

    // Create inline enemies if provided
    const inlineEnemyIds: string[] = [];
    if (input.enemies && input.enemies.length > 0) {
      if (!session.enemies) {
        session.enemies = {};
      }
      // Use the world's equipment-parser config so attack strings honor
      // its keyword sets and default abilities (sci-fi worlds, etc.).
      const rules = (await ctx.getRules(session)) as RulesContext;
      const parseOpts = getWeaponParseOptions(rules);
      for (const e of input.enemies) {
        if (session.enemies[e.id]) {
          // Enemy with this ID already exists — skip
          inlineEnemyIds.push(e.id);
          continue;
        }
        session.enemies[e.id] = {
          id: e.id,
          name: e.name,
          description: e.name,
          threat: "standard",
          abilities: e.abilities || createDefaultAbilities(),
          hp: { current: e.hp, max: e.hp },
          armor: e.armor || 0,
          conditions: [],
          attacks: e.attacks.map((a) => {
            const w = parseWeaponString(a, parseOpts);
            return {
              name: w.name,
              damage: w.damage,
              ability: w.ability,
              properties: w.properties ?? [],
              flavor: "",
            };
          }),
        };
        inlineEnemyIds.push(e.id);
      }
    }

    // Combine explicit enemyIds with inline-created ones
    const allEnemyIds = [...(input.enemyIds || []), ...inlineEnemyIds];

    // Validate all combatants exist
    const allIds = [...input.characterIds, ...allEnemyIds];
    for (const id of allIds) {
      if (!getCombatant(session, id)) {
        throw new Error(`Combatant not found: ${id}`);
      }
    }

    // Initialize combat state
    session.combat = {
      active: true,
      round: 0,
      turnOrder: allIds,
      currentTurnId: "",
      turnIndex: -1,
    };

    await ctx.sessions.save(session);

    // Emit combat started event
    emitCombatEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.COMBAT_STARTED,
      {
        characterIds: input.characterIds,
        enemyIds: allEnemyIds,
      },
      "start_combat",
      ctx.currentTurnId
    );

    return {
      message: `Combat started${inlineEnemyIds.length > 0 ? ` (${inlineEnemyIds.length} enemies created inline)` : ""}`,
      combatants: {
        characters: input.characterIds,
        enemies: allEnemyIds,
      },
      hint: "Use roll_initiative to determine turn order",
    };
  },
});
