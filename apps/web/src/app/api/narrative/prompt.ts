/**
 * Narrative System Prompt Builder
 *
 * Assembles the system prompt for the /api/narrative endpoint.
 * Uses @mythxengine/prompts for prompt composition (tone guidance).
 *
 * This is a narrative-only prompt — no tools, no structured output.
 * The AI narrates what just happened based on game context provided
 * as the user message.
 */

import { getRawPrompt, compileTemplate, PromptName } from "@mythxengine/prompts";

// ---------------------------------------------------------------------------
// Base narrative system prompt
// ---------------------------------------------------------------------------

const BASE_NARRATIVE_SYSTEM = `You are a vivid narrative engine for a tabletop RPG. Your sole purpose is to generate immersive, atmospheric narrative text that brings game events to life.

## Core Directives

- Write in **present tense**, active voice
- 1–3 short narrative sentences (50–120 words total)
- Capture atmosphere, consequence, and drama
- Do **not** list game statistics, HP values, or mechanical details
- Do **not** address the player directly ("you")
- Do **not** use meta-game language ("the party", "the player characters")
- Focus on what the characters experience, sense, and feel
- Match the emotional register to the events described

## Narrative Style

Ground each narration in concrete sensory detail: sounds, smells, the weight of air, the quality of light. Avoid generic fantasy clichés. Make each moment feel earned and specific to the situation at hand.

Your output is **plain prose only** — no headers, no lists, no JSON, no formatting marks.`;

// ---------------------------------------------------------------------------
// Tone vocabulary supplement (inline, tone-specific writing guidance)
// ---------------------------------------------------------------------------

const TONE_SUPPLEMENTS: Record<string, string> = {
  dark: `
## Tone: Dark / Gritty

Write with unflinching realism. Show the cost. Wounds bleed, victories are pyrrhic, and hope is a luxury. Use harsh, percussive language. Violence has weight and aftermath. Nothing is clean.`,

  heroic: `
## Tone: Heroic / Adventure

Write with energy and forward momentum. Characters rise to challenges, victories feel earned and glorious, and danger is a stage for courage. Use vivid, kinetic language. Even setbacks carry nobility.`,

  comedy: `
## Tone: Comedy / Lighthearted

Lean into absurdity and unexpected consequences. Timing matters — set up and subvert. Characters trip, misunderstand, and accidentally succeed. Keep the stakes low and the pratfalls high.`,

  mystery: `
## Tone: Mystery / Noir

Write with restraint and implication. What is not said matters as much as what is. Shadows hold answers. Every clue costs something. The prose should feel overcast, understated, and precise.`,

  horror: `
## Tone: Horror

Write to unsettle. Focus on wrongness — things that move wrong, sound wrong, feel wrong. Build dread through accumulation of small details. The monster is always less frightening than what it implies.`,
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build the narrative system prompt for the /api/narrative endpoint.
 *
 * Composes:
 * 1. Base narrative directives
 * 2. Tone guidance (inline supplement + @mythxengine/prompts ToneGuidance if tone specified)
 *
 * @param tone - Optional tone for genre adaptation (dark, heroic, comedy, mystery, horror)
 * @returns Assembled system prompt string
 */
export async function buildNarrativeSystemPrompt(tone?: string | null): Promise<string> {
  let prompt = BASE_NARRATIVE_SYSTEM;

  if (tone) {
    // Inline tone-specific vocabulary supplement
    const toneLower = tone.toLowerCase();
    const toneKey = Object.keys(TONE_SUPPLEMENTS).find((k) => toneLower.includes(k));
    if (toneKey) {
      prompt += "\n\n---\n\n" + TONE_SUPPLEMENTS[toneKey];
    }

    // Tone guidance from @mythxengine/prompts (full vocabulary guide)
    try {
      const toneMap: Record<string, string> = {
        dark: "TONE_DARK",
        "dark / gritty": "TONE_DARK",
        heroic: "TONE_HEROIC",
        "heroic / adventure": "TONE_HEROIC",
        comedy: "TONE_COMEDY",
        "comedy / lighthearted": "TONE_COMEDY",
        mystery: "TONE_MYSTERY",
        "mystery / noir": "TONE_MYSTERY",
        horror: "TONE_HORROR",
      };

      const toneVar = toneMap[toneLower] ?? "TONE_HEROIC";
      const toneTemplate = await getRawPrompt(PromptName.ToneGuidance);
      const toneGuidance = compileTemplate(toneTemplate, {
        TONE: tone,
        TONE_DARK: toneVar === "TONE_DARK",
        TONE_HEROIC: toneVar === "TONE_HEROIC",
        TONE_COMEDY: toneVar === "TONE_COMEDY",
        TONE_MYSTERY: toneVar === "TONE_MYSTERY",
        TONE_HORROR: toneVar === "TONE_HORROR",
      });
      prompt += "\n\n---\n\n" + toneGuidance;
    } catch {
      // ToneGuidance prompt unavailable — inline supplement is sufficient
    }
  }

  return prompt;
}
