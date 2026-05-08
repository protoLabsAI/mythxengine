/**
 * System Prompt Assembly — canonical orchestrator
 *
 * Single source of truth for the system prompt used by the live solo
 * play loop (apps/web /api/chat) AND the standalone deep-agent server
 * (apps/agent + rpg-deep-agent.ts). Previously these had two parallel
 * implementations; every prompt change risked silent drift.
 *
 * This module is a leaf — it depends only on @mythxengine/prompts so
 * it can be consumed from the web bundle without pulling in langchain.
 *
 * The prompt is assembled from three slabs:
 *
 *   1. **Pinned** (`buildPinnedSlab`) — rules, templates, party roster.
 *      Stable per-session. Anthropic prompt caching applies here.
 *
 *   2. **State** (`buildStateSlab`) — per-turn always-included signals
 *      about *now*: pre-loaded session/world snapshot, PC internal
 *      states, pacing, scene-transition nudge.
 *
 *   3. **History** (`buildHistorySlab`) — per-turn *compressible*
 *      historical summaries: priorActs today, story pages once Phase B
 *      (#70) ships. Droppable / replaceable when context pressure
 *      mounts.
 *
 * Public API exposes the two-half split: `staticPart` (= pinned slab)
 * and `dynamicPart` (= state + history concatenated). Both consumers
 * (apps/web /api/chat and the deep-agent server) want exactly this
 * shape — the chat route applies prompt caching to staticPart, the
 * server concatenates both for langchain.
 */

import { getRawPrompt, compileTemplate, PromptName } from "@mythxengine/prompts";
import { buildPinnedSlab } from "./system-prompt-pinned.js";
import { buildStateSlab } from "./system-prompt-state.js";
import { buildHistorySlab } from "./system-prompt-history.js";
import type {
  BuildSystemPromptOptions,
  DetectedGamePhase,
  GamePhase,
  PriorAct,
  StoryPage,
  SystemPromptParts,
} from "./system-prompt-types.js";

// Re-export the public types for callers that import from
// `@mythxengine/agents/system-prompt`. The `import type` form above
// keeps types tree-shakeable; this `export type` makes them visible.
export type {
  BuildSystemPromptOptions,
  DetectedGamePhase,
  GamePhase,
  PriorAct,
  StoryPage,
  SystemPromptParts,
};

// ============================================================================
// Game Phase Detection
// ============================================================================

/**
 * Detect the current game phase from session state.
 *
 * Returns "session-selection" if no session, "world-creation" if no world
 * pack, otherwise "gameplay" — even when no characters exist yet, so the
 * gameplay system prompt can drive character creation via tools.
 */
export function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): DetectedGamePhase {
  if (!session) return "session-selection";
  if (!worldPackId) return "world-creation";
  return "gameplay";
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Build the static + dynamic halves of the system prompt separately so
 * the caller can apply Anthropic prompt caching to the static slab.
 *
 * Both halves are the canonical assembly used by both apps/web /api/chat
 * (which passes them as two SystemModelMessages with cache_control on
 * the static one) and the deep-agent server (which concatenates them).
 */
export async function buildSystemPromptParts(
  options: BuildSystemPromptOptions
): Promise<SystemPromptParts> {
  const pinned = await buildPinnedSlab(options);
  const state = buildStateSlab(options);
  const history = buildHistorySlab(options);

  // dynamicPart = state + history. State first because it's about NOW;
  // history is reference material for "what came before".
  const dynamicSegments = [state, history].filter((s) => s.length > 0);
  const dynamicPart = dynamicSegments.join("\n\n---\n\n").trim();

  return { staticPart: pinned, dynamicPart };
}

/**
 * Build the full system prompt as a single string.
 *
 * Concatenates the static + dynamic halves. Used by the standalone
 * deep-agent server (apps/agent / rpg-deep-agent.ts) which passes
 * `systemPrompt` as a string to langchain's `createAgent`. The web
 * /api/chat route calls `buildSystemPromptParts` directly so it can
 * apply Anthropic prompt caching to the static slab.
 */
export async function buildSystemPrompt(options: BuildSystemPromptOptions): Promise<string> {
  const { staticPart, dynamicPart } = await buildSystemPromptParts(options);
  if (!dynamicPart) return staticPart;
  return staticPart + "\n\n---\n\n" + dynamicPart;
}

/**
 * Build the system prompt for world generation.
 *
 * Uses the World Gen Coordinator prompt template, compiled with
 * session, seed, and tier variables.
 */
export type WorldGenTier = "small" | "medium" | "large";

export async function buildWorldGenSystemPrompt(
  sessionId: string,
  campaignSeed: string,
  tier: WorldGenTier
): Promise<string> {
  const template = await getRawPrompt(PromptName.WorldGenCoordinator);
  return compileTemplate(template, {
    SESSION_ID: sessionId,
    CAMPAIGN_SEED: campaignSeed,
    TIER: tier,
  });
}
