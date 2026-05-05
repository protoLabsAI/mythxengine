/**
 * Game Loop Narrator
 *
 * Generates narrative text after significant game state changes:
 * combat resolution, scene transitions, NPC interactions, dice test
 * outcomes, and clock triggers. Narrative is pushed asynchronously
 * via the EventBus agent channel so game state updates are never blocked.
 *
 * Architecture:
 * - Per-session rolling window of recent action results (up to MAX_WINDOW)
 * - Significant-event filter determines which tools warrant narration
 * - generateText() call is fire-and-forget (errors are logged, not thrown)
 * - Result published as AGENT_NARRATION on session:*:agent channel
 */

import { generateText } from "ai";
import type { ToolContext } from "@mythxengine/types";
import { getModel } from "@/lib/ai-provider";
import { getEventBus, Channels, createEvent } from "../eventBus";
import { getTelemetryConfig } from "@/lib/langfuse";
import { withSessionSpan } from "@mythxengine/agents";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ActionRecord {
  toolName: string;
  result: unknown;
  timestamp: number;
}

export interface NarratorPayload {
  narrative: string;
  triggeredBy: string;
}

// ---------------------------------------------------------------------------
// Significant-event filter
// ---------------------------------------------------------------------------

/**
 * Tool names that warrant narrative generation after execution.
 * Covers combat resolution, scene transitions, NPC interactions,
 * dice test outcomes, and clock triggers as specified in the feature.
 */
const NARRATIVE_TOOLS = new Set<string>([
  // Combat
  "start_combat",
  "end_combat",
  "attack",
  "apply_damage",
  "next_turn",
  "roll_initiative",

  // Scene transitions
  "frame_scene",
  "suggest_scene_cut",
  "flashback",
  "advance_time",

  // NPC interactions
  "start_dialogue",
  "advance_dialogue",
  "update_relationship",

  // Dice / test outcomes
  "roll_test",
  "roll_custom_test",
  "push_roll",
  "resist_consequence",

  // Clock triggers
  "tick_clock",
  "check_clock_triggers",
  "start_situation_clock",

  // Key story beats
  "reveal_clue",
  "reveal_lead",
]);

/**
 * Returns true if the given tool name should trigger narrative generation.
 */
export function isSignificantEvent(toolName: string): boolean {
  return NARRATIVE_TOOLS.has(toolName);
}

// ---------------------------------------------------------------------------
// Per-session rolling context window
// ---------------------------------------------------------------------------

const MAX_WINDOW = 10;

/** In-memory rolling window of recent action records per session */
const _sessionWindows = new Map<string, ActionRecord[]>();

function getWindow(sessionId: string): ActionRecord[] {
  if (!_sessionWindows.has(sessionId)) {
    _sessionWindows.set(sessionId, []);
  }
  return _sessionWindows.get(sessionId)!;
}

function appendToWindow(sessionId: string, record: ActionRecord): void {
  const window = getWindow(sessionId);
  window.push(record);
  if (window.length > MAX_WINDOW) {
    window.splice(0, window.length - MAX_WINDOW);
  }
}

/**
 * Retrieve the recent action history for a session (copy).
 * Exposed for testing.
 */
export function getSessionWindow(sessionId: string): ActionRecord[] {
  return [...getWindow(sessionId)];
}

/**
 * Clear the context window for a session (e.g., on session reset).
 */
export function clearSessionWindow(sessionId: string): void {
  _sessionWindows.delete(sessionId);
}

// ---------------------------------------------------------------------------
// Narrative prompt assembly
// ---------------------------------------------------------------------------

async function buildNarrativePrompt(
  sessionId: string,
  triggeredBy: string,
  window: ActionRecord[],
  ctx: ToolContext
): Promise<string> {
  const lines: string[] = [];

  // --- World summary ---
  const session = await ctx.sessions.get(sessionId);
  if (session?.worldPackId && ctx.worldPacks.getSummary) {
    try {
      const summary = await ctx.worldPacks.getSummary(session.worldPackId);
      if (summary) {
        lines.push(`## World Summary\n${JSON.stringify(summary, null, 2)}`);
      }
    } catch {
      // World pack may not be loaded yet — skip silently
    }
  }

  // --- Session snapshot ---
  if (session) {
    const characterNames = Object.values(
      session.characters as Record<string, { name?: string; archetype?: string }>
    )
      .map((c) => `${c.name ?? "?"} (${c.archetype ?? "unknown"})`)
      .join(", ");
    if (characterNames) {
      lines.push(`## Party\n${characterNames}`);
    }

    if (session.combat) {
      lines.push(`## Combat State\nRound ${session.combat.round ?? 1}. Current combatants active.`);
    }

    if (session.worldState && Object.keys(session.worldState).length > 0) {
      // Only include a compact slice to avoid blowing the context
      const stateKeys = Object.keys(session.worldState).slice(0, 5).join(", ");
      lines.push(`## World State Keys\n${stateKeys}`);
    }
  }

  // --- Recent action history ---
  if (window.length > 0) {
    const historyLines = window.map((r, i) => {
      const resultStr =
        typeof r.result === "object"
          ? JSON.stringify(r.result).slice(0, 300)
          : String(r.result).slice(0, 300);
      return `${i + 1}. [${r.toolName}] → ${resultStr}`;
    });
    lines.push(`## Recent Actions\n${historyLines.join("\n")}`);
  }

  // --- Triggering event ---
  lines.push(`## Current Trigger\nTool just executed: ${triggeredBy}`);

  // --- Instruction ---
  lines.push(
    `## Task\nYou are a vivid narrative engine for a tabletop RPG. Based on the context above, ` +
      `write 1-3 short narrative sentences (50-120 words) describing what just happened from a ` +
      `dramatic, immersive perspective. Do not list game stats. Do not address the player directly. ` +
      `Write in present tense, active voice. Focus on atmosphere, consequence, and drama.`
  );

  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// Core public API
// ---------------------------------------------------------------------------

/**
 * Record a tool result in the session's context window and, if the tool
 * is significant, trigger async narrative generation.
 *
 * This function is intentionally fire-and-forget — it never throws.
 * Game state updates complete independently of the narrative pipeline.
 *
 * @param sessionId  - Session the action belongs to
 * @param toolName   - Name of the tool that just resolved
 * @param result     - Tool result payload
 * @param ctx        - Game loop ToolContext (for session/world data)
 */
export function triggerNarration(
  sessionId: string,
  toolName: string,
  result: unknown,
  ctx: ToolContext
): void {
  // Always record the action to maintain history even for non-narrative events
  appendToWindow(sessionId, { toolName, result, timestamp: Date.now() });

  if (!isSignificantEvent(toolName)) {
    return;
  }

  // Fire-and-forget: narrative generation must never block game state updates
  void generateNarrative(sessionId, toolName, ctx).catch((err) => {
    console.error(`[Narrator] Narrative generation failed for session "${sessionId}":`, err);
  });
}

/**
 * Generate narrative text for a session and publish it to the agent channel.
 * Internal — called from triggerNarration.
 */
async function generateNarrative(
  sessionId: string,
  triggeredBy: string,
  ctx: ToolContext
): Promise<void> {
  const window = getWindow(sessionId);
  const prompt = await buildNarrativePrompt(sessionId, triggeredBy, window, ctx);

  const model = getModel(undefined, "scene-framer");

  const { text } = await withSessionSpan(
    "narrator:generate",
    sessionId,
    { "narrator.triggered_by": triggeredBy },
    () =>
      generateText({
        model,
        prompt,
        maxOutputTokens: 256,
        ...getTelemetryConfig("narrator", { sessionId }),
      })
  );

  const narrative = text.trim();
  if (!narrative) {
    console.warn(`[Narrator] Empty narrative for session "${sessionId}", tool "${triggeredBy}"`);
    return;
  }

  const eventBus = getEventBus();
  const channel = Channels.agent(sessionId);

  eventBus.publish<NarratorPayload>(
    channel,
    createEvent<NarratorPayload>(
      "AGENT_NARRATION",
      channel,
      { narrative, triggeredBy },
      { type: "agent", nodeId: "narrator" },
      sessionId
    )
  );

  console.log(
    `[Narrator] Published AGENT_NARRATION for session "${sessionId}", triggered by "${triggeredBy}" (${narrative.length} chars)`
  );
}
