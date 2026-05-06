/**
 * Apply Condition Tool (Shared)
 *
 * Add a condition to a character (out of combat). Doesn't recalc
 * combat-effects sheet — that's `add_combat_condition`'s job. Use
 * this for narrative status (Wounded, Inspired, Hungover, etc.)
 * outside of an active combat encounter.
 *
 * Part of the intent-named character-state tools that replaced
 * `update_character`. See docs/audits/chat-flow-audit.md §3 + §5 P1.2.
 */

import { z } from "zod";
import { defineSharedTool, type Condition } from "@mythxengine/types";
import { EventTypes } from "../events/channels.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";

/**
 * Same coercion as add_combat_condition — LLMs occasionally pass the
 * condition object as a JSON string instead of structured input.
 */
const coerceCondition = z.preprocess(
  (val) => (typeof val === "string" ? JSON.parse(val) : val),
  z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    duration: z.union([z.coerce.number(), z.literal("permanent"), z.literal("until_rest")]),
    stackable: z.coerce.boolean().optional().default(false),
  })
);

export const ApplyConditionInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character receiving the condition"),
  condition: coerceCondition.describe(
    "Condition to apply. duration is rounds (number), 'permanent', or 'until_rest'."
  ),
});

export type ApplyConditionInput = z.infer<typeof ApplyConditionInputSchema>;

export interface ApplyConditionOutput {
  character: string;
  condition: string;
  message: string;
}

export const applyConditionTool = defineSharedTool({
  name: "apply_condition",
  description:
    "Add a condition to a character (narrative/exploration). For combat, use `add_combat_condition` instead so combat effects (advantage/disadvantage, modifiers) are picked up.",
  inputSchema: ApplyConditionInputSchema,
  emits: [EventTypes.CHARACTER_UPDATED],

  handler: async (input, ctx): Promise<ApplyConditionOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }
    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    const condition: Condition = {
      id: input.condition.id,
      name: input.condition.name,
      description: input.condition.description,
      duration: input.condition.duration,
      effects: [],
      stackable: input.condition.stackable,
    };
    character.conditions.push(condition);
    await ctx.sessions.save(session);

    emitCharacterUpdatedFor(
      ctx.eventBus,
      input.sessionId,
      character,
      session,
      { addedCondition: condition.name },
      "apply_condition"
    );

    return {
      character: character.name,
      condition: condition.name,
      message: `${condition.name} applied to ${character.name}`,
    };
  },
});
