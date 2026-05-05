/**
 * AI Companion Agent
 *
 * Independent decision-maker for AI companions during action rounds.
 * Uses a fast model (Haiku) to decide what each AI companion does
 * when the GM calls requestPartyActions.
 */

import { generateObject } from "ai";
import { z } from "zod";
import { getModel } from "@/lib/ai-provider";
import { withSessionSpan } from "@mythxengine/agents";

export interface CompanionDecisionOptions {
  sessionId: string;
  characterName: string;
  characterId: string;
  playstyle: string;
  personality?: string;
  companionState?: {
    loyalty: number;
    mood: string;
    grievances: string[];
    disagreements: string[];
  };
  situation: string;
  options?: Array<{ id: string; label: string; description?: string }>;
  recentContext?: string;
}

export interface CompanionDecision {
  action: string;
  reasoning: string;
  optionId?: string;
}

const CompanionDecisionSchema = z.object({
  action: z.string().describe("What the companion does"),
  reasoning: z.string().describe("Brief internal reasoning (1-2 sentences)"),
  optionId: z.string().optional().describe("Selected option ID if choosing from options"),
});

/**
 * Get a decision from an AI companion for an action round.
 * Uses a fast model for speed and cost efficiency.
 */
export async function getCompanionDecision(
  opts: CompanionDecisionOptions
): Promise<CompanionDecision> {
  // The "ai-player" role maps to the fast tier; let the tier config
  // choose the model (gateway-friendly).
  const model = getModel(undefined, "ai-player");

  try {
    return await withSessionSpan(
      "ai-companion:decide",
      opts.sessionId,
      {
        "ai_companion.character_id": opts.characterId ?? "",
        "ai_companion.character_name": opts.characterName ?? "",
      },
      async () => {
        const { object } = await generateObject({
          model,
          schema: CompanionDecisionSchema,
          prompt: buildCompanionPrompt(opts),
          maxOutputTokens: 500,
          providerOptions: {
            anthropic: {
              thinking: { type: "disabled" },
            },
          },
        });
        return object;
      }
    );
  } catch (err) {
    // Fallback: if JSON parse fails (truncated output, malformed response),
    // return a safe default action based on playstyle
    console.error("[AI Companion] Decision failed, using fallback:", err);
    return {
      action: opts.options?.[0]?.label ?? "Wait and observe",
      reasoning: "Could not decide — defaulting to cautious action",
      optionId: opts.options?.[0]?.id,
    };
  }
}

function buildCompanionPrompt(opts: CompanionDecisionOptions): string {
  const lines: string[] = [];
  lines.push(`You are ${opts.characterName}, a ${opts.playstyle} character.`);

  if (opts.personality) {
    lines.push(`Personality: ${opts.personality}`);
  }

  if (opts.companionState) {
    lines.push(`Current mood: ${opts.companionState.mood}`);
    lines.push(`Loyalty to party: ${opts.companionState.loyalty}/100`);
    if (opts.companionState.grievances.length > 0) {
      lines.push(`Grievances: ${opts.companionState.grievances.join("; ")}`);
    }
  }

  lines.push("");
  lines.push(`Situation: ${opts.situation}`);

  if (opts.recentContext) {
    lines.push(`Recent events: ${opts.recentContext}`);
  }

  if (opts.options && opts.options.length > 0) {
    lines.push("");
    lines.push("Available actions:");
    for (const opt of opts.options) {
      lines.push(`- ${opt.id}: ${opt.label}${opt.description ? ` (${opt.description})` : ""}`);
    }
    lines.push("You may also take a completely different action if it fits your character.");
  }

  lines.push("");
  lines.push(`Decide what ${opts.characterName} does. Stay in character. Be brief.`);

  return lines.join("\n");
}
