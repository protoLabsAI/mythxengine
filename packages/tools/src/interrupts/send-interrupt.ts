/**
 * Send Interrupt Tool (Shared)
 *
 * Emits an INTERRUPT_REQUEST event to the session's interrupt channel.
 * The frontend InterruptContext listens for these events and shows the
 * appropriate form overlay for human players. AI players are handled
 * by the InterruptCoordinator in the agent layer.
 */

import { z } from "zod";
import { randomUUID } from "crypto";
import { defineSharedTool } from "@rpg-mcp/types";
import { emitInterruptRequest } from "../events/emitters.js";
import { EventTypes } from "../events/channels.js";

const SelectionOptionSchema = z.object({
  id: z.string().describe("Unique option ID"),
  label: z.string().describe("Display label"),
  description: z.string().optional().describe("Option description"),
});

export const SendInterruptInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  type: z
    .enum([
      "PROPOSE_ACTION",
      "CHOOSE_COMBAT_ACTION",
      "ROLL_TEST",
      "CONFIRMATION",
      "SELECTION",
      "FREE_TEXT",
      "PUSH_ROLL",
      "RESIST_CONSEQUENCE",
      "SET_POSITION_EFFECT",
    ])
    .describe("Type of interrupt to send"),
  prompt: z.string().describe("Prompt text to display to the player"),
  characterId: z
    .string()
    .optional()
    .describe("Target character ID (if applicable)"),
  playerId: z
    .string()
    .optional()
    .describe("Target player ID (if known)"),
  skill: z
    .string()
    .optional()
    .describe("For ROLL_TEST: the skill/ability being tested"),
  difficulty: z
    .number()
    .optional()
    .describe("For ROLL_TEST: the difficulty target"),
  options: z
    .array(SelectionOptionSchema)
    .optional()
    .describe("For SELECTION: available options"),
  actions: z
    .array(z.string())
    .optional()
    .describe("For CHOOSE_COMBAT_ACTION: available actions"),
  defaultAnswer: z
    .boolean()
    .optional()
    .describe("For CONFIRMATION: default answer"),
  timeoutMs: z
    .number()
    .optional()
    .describe("Timeout in milliseconds (default: 30000 for human, 5000 for AI)"),
});

export type SendInterruptInput = z.infer<typeof SendInterruptInputSchema>;

export interface SendInterruptOutput {
  message: string;
  interruptId: string;
  type: string;
  targetCharacterId?: string;
  targetPlayerId?: string;
  timeoutMs: number;
}

export const sendInterruptTool = defineSharedTool({
  name: "send_interrupt",
  description:
    "Send an interrupt request to a player for input (action choice, roll confirmation, etc.). The player will see a form overlay and their response will be published as an INTERRUPT_RESPONSE event.",
  inputSchema: SendInterruptInputSchema,
  emits: [EventTypes.INTERRUPT_REQUEST],

  handler: async (input, ctx): Promise<SendInterruptOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Resolve player from characterId if playerId not provided
    let playerId = input.playerId;
    if (!playerId && input.characterId) {
      const players = session.players || {};
      const player = Object.values(players).find(
        (p) => p.characterId === input.characterId
      );
      if (player) {
        playerId = player.id;
      }
    }

    // Determine timeout (default 30s for human, 5s for AI)
    let timeoutMs = input.timeoutMs ?? 30000;
    if (playerId) {
      const player = (session.players || {})[playerId];
      if (player?.controlType === "ai") {
        timeoutMs = input.timeoutMs ?? 5000;
      }
    }

    const interruptId = randomUUID();

    // Build interrupt request payload matching InterruptRequest interface
    const interruptPayload = {
      id: interruptId,
      type: input.type,
      prompt: input.prompt,
      characterId: input.characterId,
      playerId,
      context: {
        skill: input.skill,
        difficulty: input.difficulty,
        options: input.options,
        actions: input.actions,
        defaultAnswer: input.defaultAnswer,
        timeoutMs,
      },
      timestamp: Date.now(),
    };

    // Emit to interrupt channel
    emitInterruptRequest(
      ctx.eventBus,
      input.sessionId,
      interruptPayload,
      "send_interrupt"
    );

    return {
      message: `Interrupt sent: ${input.type} — "${input.prompt}"`,
      interruptId,
      type: input.type,
      targetCharacterId: input.characterId,
      targetPlayerId: playerId,
      timeoutMs,
    };
  },
});
