/**
 * System Prompt Builder
 *
 * Ported from apps/web/src/app/api/chat/system-prompt.ts.
 * Assembles the system prompt from @rpg-mcp/prompts markdown files.
 */

import { getRawPrompt, compileTemplate, PromptName } from "@rpg-mcp/prompts";

// ============================================================================
// Game Phase Detection
// ============================================================================

export type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

export function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): GamePhase {
  if (!session) return "session-selection";
  if (!worldPackId) return "world-creation";
  if (Object.keys(session.characters).length === 0) return "character-creation";
  return "gameplay";
}

// ============================================================================
// Phase Prompt Loading
// ============================================================================

async function loadPhasePrompt(phase: GamePhase): Promise<string | null> {
  switch (phase) {
    case "session-selection":
      return getRawPrompt(PromptName.PhaseSessionSelection);
    case "gameplay":
      return getRawPrompt(PromptName.PhaseGameplay);
    default:
      return null;
  }
}

// ============================================================================
// Tone Guidance
// ============================================================================

async function loadToneGuidance(tone: string | null): Promise<string | null> {
  if (!tone) return null;

  const toneTemplate = await getRawPrompt(PromptName.ToneGuidance);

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

  const toneLower = tone.toLowerCase();
  const toneVar = toneMap[toneLower] ?? "TONE_HEROIC";

  const variables: Record<string, string | boolean> = {
    TONE: tone,
    TONE_DARK: toneVar === "TONE_DARK",
    TONE_HEROIC: toneVar === "TONE_HEROIC",
    TONE_COMEDY: toneVar === "TONE_COMEDY",
    TONE_MYSTERY: toneVar === "TONE_MYSTERY",
    TONE_HORROR: toneVar === "TONE_HORROR",
  };

  return compileTemplate(toneTemplate, variables);
}

// ============================================================================
// System Prompt Assembly
// ============================================================================

export interface BuildSystemPromptOptions {
  sessionId: string;
  worldPackId?: string;
  phase?: GamePhase;
  tone?: string | null;
}

export async function buildSystemPrompt(options: BuildSystemPromptOptions): Promise<string> {
  const { sessionId, worldPackId, phase, tone } = options;

  // 1. Base system prompt
  const baseTemplate = await getRawPrompt(PromptName.DeepAgentSystem);
  let systemPrompt = compileTemplate(baseTemplate, {
    SESSION_ID: sessionId,
    WORLD_PACK_ID: worldPackId ?? "none",
  });

  // 2. Phase-specific prompt
  if (phase) {
    const phasePrompt = await loadPhasePrompt(phase);
    if (phasePrompt) {
      systemPrompt += "\n\n---\n\n" + phasePrompt;
    }

    if (phase === "gameplay") {
      const scenePacingPrompt = await getRawPrompt("RPG MCP Scene Pacing");
      systemPrompt += "\n\n---\n\n" + scenePacingPrompt;
    }
  }

  // 3. Action rendering + player interaction + engine flows
  if (phase === "gameplay" || phase === "character-creation") {
    const actionRenderingPrompt = await getRawPrompt("RPG MCP Action Rendering");
    systemPrompt += "\n\n---\n\n" + actionRenderingPrompt;

    const playerInteractionPrompt = await getRawPrompt("RPG MCP Player Interaction");
    systemPrompt += "\n\n---\n\n" + playerInteractionPrompt;

    const engineFlowsPrompt = await getRawPrompt("RPG MCP Engine Flows");
    systemPrompt += "\n\n---\n\n" + engineFlowsPrompt;
  }

  // 4. Tone guidance
  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) {
      systemPrompt += "\n\n---\n\n" + toneGuidance;
    }
  }

  // 5. Image generation during gameplay
  if (phase === "gameplay") {
    const imageGenPrompt = await getRawPrompt("RPG MCP Image Generation");
    systemPrompt += "\n\n---\n\n" + imageGenPrompt;
  }

  // 6. Assist mode (always)
  const assistModePrompt = await getRawPrompt(PromptName.AssistMode);
  systemPrompt += "\n\n---\n\n" + assistModePrompt;

  return systemPrompt;
}

export async function buildWorldGenSystemPrompt(
  sessionId: string,
  campaignSeed: string,
  tier: string
): Promise<string> {
  const template = await getRawPrompt(PromptName.WorldGenCoordinator);
  return compileTemplate(template, {
    SESSION_ID: sessionId,
    CAMPAIGN_SEED: campaignSeed,
    TIER: tier,
  });
}
