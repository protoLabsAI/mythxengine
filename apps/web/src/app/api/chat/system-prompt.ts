/**
 * System Prompt Builder
 *
 * Assembles the system prompt from @rpg-mcp/prompts markdown files.
 * Replicates the prompt assembly logic from packages/agents/src/rpg-deep-agent.ts
 * for use with Vercel AI SDK streamText().
 *
 * Prompt composition order:
 * 1. Base system prompt (Deep Agent System)
 * 2. Phase-specific prompt (session-selection, gameplay, etc.)
 * 3. Scene pacing (gameplay only)
 * 4. Action rendering + player interaction + engine flows (gameplay/character-creation)
 * 5. Companion intelligence rules (gameplay only)
 * 6. Tone guidance (if tone specified)
 * 7. Image generation (gameplay only)
 * 8. Assist mode (always)
 */

import { getRawPrompt, compileTemplate, PromptName } from "@rpg-mcp/prompts";

// ============================================================================
// Game Phase Detection
// ============================================================================

/**
 * Game phases for prompt injection
 */
export type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

/**
 * Detect the current game phase from session state.
 *
 * @param session - The current session (null if no session)
 * @param worldPackId - The active world pack ID (undefined if none)
 * @returns The detected game phase
 */
export function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): GamePhase {
  if (!session) {
    return "session-selection";
  }

  if (!worldPackId) {
    return "world-creation";
  }

  const characterCount = Object.keys(session.characters).length;
  if (characterCount === 0) {
    return "character-creation";
  }

  return "gameplay";
}

// ============================================================================
// Phase Prompt Loading
// ============================================================================

/**
 * Load phase-specific prompt content
 */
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

/**
 * Load tone guidance prompt if a tone is specified
 */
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
  playMode?: "interactive" | "auto";
}

/**
 * Build the full system prompt by composing base + phase + tone + guidelines.
 *
 * This replicates the loadSystemPrompt logic from rpg-deep-agent.ts
 * so the AI SDK route produces identical behavior to the LangGraph agent.
 */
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

    // Scene pacing during gameplay
    if (phase === "gameplay") {
      const scenePacingPrompt = await getRawPrompt("RPG MCP Scene Pacing");
      systemPrompt += "\n\n---\n\n" + scenePacingPrompt;
    }
  }

  // 3. Action rendering + player interaction + engine flows (gameplay/character-creation)
  if (phase === "gameplay" || phase === "character-creation") {
    const actionRenderingPrompt = await getRawPrompt("RPG MCP Action Rendering");
    systemPrompt += "\n\n---\n\n" + actionRenderingPrompt;

    const playerInteractionPrompt = await getRawPrompt("RPG MCP Player Interaction");
    systemPrompt += "\n\n---\n\n" + playerInteractionPrompt;

    const engineFlowsPrompt = await getRawPrompt("RPG MCP Engine Flows");
    systemPrompt += "\n\n---\n\n" + engineFlowsPrompt;
  }

  // 5. Companion intelligence rules (gameplay only)
  if (phase === "gameplay") {
    const companionIntelligencePrompt = await getRawPrompt(PromptName.CompanionIntelligence);
    systemPrompt += "\n\n---\n\n" + companionIntelligencePrompt;
  }

  // 5b. Auto-mode rules (gameplay only, when playMode is "auto")
  if (phase === "gameplay" && options.playMode === "auto") {
    const autoModePrompt = await getRawPrompt("RPG MCP Auto Mode");
    systemPrompt += "\n\n---\n\n" + autoModePrompt;
  }

  // 6. Tone guidance
  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) {
      systemPrompt += "\n\n---\n\n" + toneGuidance;
    }
  }

  // 7. Image generation during gameplay
  if (phase === "gameplay") {
    const imageGenPrompt = await getRawPrompt("RPG MCP Image Generation");
    systemPrompt += "\n\n---\n\n" + imageGenPrompt;
  }

  // 8. Assist mode (always)
  const assistModePrompt = await getRawPrompt(PromptName.AssistMode);
  systemPrompt += "\n\n---\n\n" + assistModePrompt;

  return systemPrompt;
}

/**
 * Build the system prompt for world generation.
 *
 * Uses the World Gen Coordinator prompt template, compiled with
 * session, seed, and tier variables.
 */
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
