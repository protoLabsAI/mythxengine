/**
 * Auto-Mode Manager
 *
 * Drives autonomous gameplay by ticking on a configurable interval, calling
 * the AI decision engine to pick the next tool/action, then publishing it to
 * the EventBus action channel so the existing game-loop service executes it.
 *
 * Architecture:
 * - Per-session state: idle | running | paused
 * - Each tick: decideNextAction() → publish to session:*:action
 * - Game loop index.ts starts/stops auto-mode when set_play_mode resolves
 * - Explicit control available via session:*:automode channel
 */

import { z } from "zod";
import { generateObject } from "ai";
import type { ToolContext } from "@mythxengine/types";
import { getModel } from "@/lib/ai-provider";
import { getEventBus, Channels, createEvent } from "../eventBus";
import { getGameLoopContext } from "./context";
import { getToolRegistry } from "./registry";
import { getTelemetryConfig } from "@/lib/langfuse";
import { withSessionSpan } from "@mythxengine/agents";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AutoModeStatus = "idle" | "running" | "paused";

export interface AutoModeConfig {
  /** Tick interval in milliseconds (default: 3000) */
  tickIntervalMs: number;
}

export interface AutoModeControlMessage {
  command: "start" | "stop" | "pause" | "resume";
  /** Optional tick interval override (for start command) */
  tickIntervalMs?: number;
}

/** Structured AI decision: tool name + validated input */
export interface Decision {
  tool: string;
  input: Record<string, unknown>;
  reasoning?: string;
}

// ---------------------------------------------------------------------------
// Decision schema for generateObject
// ---------------------------------------------------------------------------

const DecisionSchema = z.object({
  tool: z.string().describe("The exact tool name to invoke from the available tool list"),
  input: z
    .record(z.unknown())
    .describe("Tool input parameters as an object. Always include sessionId."),
  reasoning: z.string().optional().describe("One sentence explaining why this action was chosen"),
});

// ---------------------------------------------------------------------------
// Per-session state
// ---------------------------------------------------------------------------

interface AutoModeSession {
  status: AutoModeStatus;
  timerId: ReturnType<typeof setInterval> | null;
  config: AutoModeConfig;
  /** Whether a tick is currently executing (prevents overlapping ticks) */
  ticking: boolean;
}

const DEFAULT_TICK_INTERVAL_MS = 3000;
const _sessions = new Map<string, AutoModeSession>();

function getOrCreate(sessionId: string): AutoModeSession {
  if (!_sessions.has(sessionId)) {
    _sessions.set(sessionId, {
      status: "idle",
      timerId: null,
      config: { tickIntervalMs: DEFAULT_TICK_INTERVAL_MS },
      ticking: false,
    });
  }
  return _sessions.get(sessionId)!;
}

// ---------------------------------------------------------------------------
// AI Decision
// ---------------------------------------------------------------------------

/**
 * Build a concise game-state prompt for the AI decision engine.
 */
async function buildDecisionContext(sessionId: string, ctx: ToolContext): Promise<string> {
  const session = await ctx.sessions.get(sessionId);
  if (!session) {
    return `Session ${sessionId} — no state available.`;
  }

  const lines: string[] = [];

  // Party
  const characterNames = Object.values(
    session.characters as Record<string, { name?: string; archetype?: string }>
  )
    .map((c) => `${c.name ?? "?"} (${c.archetype ?? "unknown"})`)
    .join(", ");
  if (characterNames) {
    lines.push(`Party: ${characterNames}`);
  }

  // Combat state
  if (session.combat) {
    lines.push(
      `COMBAT ACTIVE — Round ${session.combat.round ?? 1}. ` +
        `Enemies: ${Object.keys(session.enemies ?? {}).length}. ` +
        `Party HP: ${Object.values(
          session.characters as Record<string, { hp?: { current?: number } }>
        )
          .map((c) => c.hp?.current ?? "?")
          .join("/")}`
    );
  }

  // Game time
  if (session.gameTime) {
    lines.push(
      `Time: Day ${session.gameTime.day}, ${session.gameTime.hour}:${String(session.gameTime.minute).padStart(2, "0")}`
    );
  }

  // Active clocks
  if (session.activeClocks && session.activeClocks.length > 0) {
    const clocks = session.activeClocks
      .filter((c) => !c.paused)
      .map((c) => `${c.name} [${c.currentStage + 1}/${c.totalStages}]`)
      .join(", ");
    if (clocks) lines.push(`Active clocks: ${clocks}`);
  }

  // World flags (first 5)
  if (session.flags && session.flags.length > 0) {
    lines.push(`Flags: ${session.flags.slice(0, 5).join(", ")}`);
  }

  // World state keys (first 5)
  if (session.worldState && Object.keys(session.worldState).length > 0) {
    lines.push(`World state: ${Object.keys(session.worldState).slice(0, 5).join(", ")}`);
  }

  return lines.join("\n") || "No state data available.";
}

/**
 * Build a compact list of available tools for the prompt.
 * Limits to the most gameplay-relevant tools to keep the prompt concise.
 */
function buildToolList(): string {
  const registry = getToolRegistry();
  // Prioritise tools relevant to autonomous gameplay
  const priority = new Set([
    "frame_scene",
    "advance_time",
    "attack",
    "apply_damage",
    "next_turn",
    "roll_test",
    "roll_custom_test",
    "start_dialogue",
    "advance_dialogue",
    "take_rest",
    "generate_narrative",
    "tick_clock",
    "reveal_clue",
    "reveal_lead",
    "start_combat",
    "end_combat",
  ]);

  const priorityTools: string[] = [];
  const otherTools: string[] = [];

  for (const [name, tool] of registry.entries()) {
    if (name === "set_play_mode") continue; // Never auto-invoke play mode changes
    const entry = `- ${name}: ${(tool as { description?: string }).description ?? "no description"}`;
    if (priority.has(name)) {
      priorityTools.push(entry);
    } else {
      otherTools.push(entry);
    }
  }

  // Return priority tools + first 10 others
  return [...priorityTools, ...otherTools.slice(0, 10)].join("\n");
}

/**
 * Ask the AI to decide the next game action based on current session state.
 *
 * @param sessionId - Session to make a decision for
 * @param ctx - ToolContext (for session/world data access)
 * @returns Structured decision with tool name and input
 */
export async function decideNextAction(sessionId: string, ctx: ToolContext): Promise<Decision> {
  const stateContext = await buildDecisionContext(sessionId, ctx);
  const toolList = buildToolList();

  const prompt = [
    "You are an autonomous RPG game director. Analyze the game state and choose the single best next action.",
    "",
    "## Current Game State",
    stateContext,
    "",
    "## Available Tools",
    toolList,
    "",
    "## Instructions",
    `Choose ONE tool to invoke next. Always include sessionId: "${sessionId}" in the input.`,
    "If combat is active, prioritize combat tools (attack, apply_damage, next_turn).",
    "If exploring, advance the scene (frame_scene, advance_time, reveal_clue).",
    "If dialogue is active, advance it (advance_dialogue).",
    "Keep the game moving forward. Do not call set_play_mode.",
  ].join("\n");

  const model = getModel(undefined, "orchestrator");

  const { object } = await withSessionSpan("auto-mode:decide", sessionId, {}, () =>
    generateObject({
      model,
      schema: DecisionSchema,
      prompt,
      maxOutputTokens: 512,
      ...getTelemetryConfig("auto-mode", { sessionId }),
    })
  );

  // Ensure sessionId is always present in the input
  return {
    tool: object.tool,
    input: { ...object.input, sessionId },
    reasoning: object.reasoning,
  };
}

// ---------------------------------------------------------------------------
// Tick execution
// ---------------------------------------------------------------------------

/**
 * Execute one auto-mode tick: decide next action and publish it to the
 * EventBus action channel so the game loop service handles execution.
 */
async function executeTick(sessionId: string): Promise<void> {
  const session = getOrCreate(sessionId);

  // Prevent overlapping ticks
  if (session.ticking) {
    console.log(`[AutoMode] Tick skipped for session "${sessionId}" — previous tick still running`);
    return;
  }

  session.ticking = true;

  try {
    const ctx = getGameLoopContext();

    // Verify session still has auto-mode enabled
    const sessionState = await ctx.sessions.get(sessionId);
    if (!sessionState || sessionState.playMode !== "auto") {
      console.log(`[AutoMode] Session "${sessionId}" is no longer in auto mode — stopping`);
      stopAutoMode(sessionId);
      return;
    }

    // Get AI decision
    const decision = await decideNextAction(sessionId, ctx);
    console.log(
      `[AutoMode] Session "${sessionId}" decided: ${decision.tool}${
        decision.reasoning ? ` (${decision.reasoning})` : ""
      }`
    );

    // Publish to action channel — game loop service handles execution
    const eventBus = getEventBus();
    const actionChannel = Channels.action(sessionId);

    eventBus.publish(
      actionChannel,
      createEvent(
        "PLAYER_ACTION",
        actionChannel,
        {
          tool: decision.tool,
          input: decision.input,
          sessionId,
          actorId: undefined,
        },
        { type: "agent", nodeId: "auto-mode" },
        sessionId
      )
    );
  } catch (err) {
    console.error(
      `[AutoMode] Tick failed for session "${sessionId}":`,
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    session.ticking = false;
  }
}

// ---------------------------------------------------------------------------
// Public control API
// ---------------------------------------------------------------------------

/**
 * Start auto-mode for a session. Safe to call if already running — restarts
 * the timer with the new interval if one is provided.
 *
 * @param sessionId - Session to start auto-mode for
 * @param tickIntervalMs - Tick interval in milliseconds (default: 3000)
 */
export function startAutoMode(
  sessionId: string,
  tickIntervalMs: number = DEFAULT_TICK_INTERVAL_MS
): void {
  const session = getOrCreate(sessionId);

  // Clear existing timer
  if (session.timerId !== null) {
    clearInterval(session.timerId);
    session.timerId = null;
  }

  session.config.tickIntervalMs = tickIntervalMs;
  session.status = "running";

  // Execute the first tick immediately, then on interval
  void executeTick(sessionId).catch((err) => {
    console.error(`[AutoMode] Initial tick error for session "${sessionId}":`, err);
  });

  session.timerId = setInterval(() => {
    if (session.status === "running") {
      void executeTick(sessionId).catch((err) => {
        console.error(`[AutoMode] Tick error for session "${sessionId}":`, err);
      });
    }
  }, tickIntervalMs);

  console.log(`[AutoMode] Started for session "${sessionId}" with ${tickIntervalMs}ms interval`);
}

/**
 * Stop auto-mode for a session and clean up resources.
 */
export function stopAutoMode(sessionId: string): void {
  const session = _sessions.get(sessionId);
  if (!session) return;

  if (session.timerId !== null) {
    clearInterval(session.timerId);
    session.timerId = null;
  }

  session.status = "idle";
  console.log(`[AutoMode] Stopped for session "${sessionId}"`);
}

/**
 * Pause auto-mode for a session. The timer keeps running but ticks are skipped.
 * Call resumeAutoMode() to resume ticking.
 */
export function pauseAutoMode(sessionId: string): void {
  const session = _sessions.get(sessionId);
  if (!session || session.status !== "running") return;

  session.status = "paused";
  console.log(`[AutoMode] Paused for session "${sessionId}"`);
}

/**
 * Resume a paused auto-mode session.
 */
export function resumeAutoMode(sessionId: string): void {
  const session = _sessions.get(sessionId);
  if (!session || session.status !== "paused") return;

  session.status = "running";
  console.log(`[AutoMode] Resumed for session "${sessionId}"`);
}

/**
 * Get current auto-mode status for a session.
 */
export function getAutoModeStatus(sessionId: string): AutoModeStatus {
  return _sessions.get(sessionId)?.status ?? "idle";
}

/**
 * Apply a control message to a session.
 * Convenience function for handling EventBus control messages.
 */
export function applyAutoModeCommand(sessionId: string, message: AutoModeControlMessage): void {
  switch (message.command) {
    case "start":
      startAutoMode(sessionId, message.tickIntervalMs);
      break;
    case "stop":
      stopAutoMode(sessionId);
      break;
    case "pause":
      pauseAutoMode(sessionId);
      break;
    case "resume":
      resumeAutoMode(sessionId);
      break;
  }
}

/**
 * Stop all active auto-mode sessions. Called on server shutdown.
 */
export function stopAllAutoMode(): void {
  for (const sessionId of _sessions.keys()) {
    stopAutoMode(sessionId);
  }
  _sessions.clear();
  console.log("[AutoMode] All sessions stopped");
}
