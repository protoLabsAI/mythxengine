/**
 * Interrupt Coordinator
 *
 * Routes interrupt requests based on pattern type, handles AI player
 * auto-response, and provides default responses for timeouts.
 *
 * Pattern types:
 * - SINGLE_PLAYER: One player decides (most common)
 * - ALL_SIMULTANEOUS: All participants respond, use first/majority
 * - ALL_SEQUENTIAL: Each participant responds in order
 */

import type { IEventBus, ISessionManager } from "@rpg-mcp/types";

// ============================================================================
// Types
// ============================================================================

export type InterruptType =
  | "PROPOSE_ACTION"
  | "CHOOSE_COMBAT_ACTION"
  | "ROLL_TEST"
  | "CONFIRMATION"
  | "SELECTION"
  | "FREE_TEXT"
  | "PUSH_ROLL"
  | "RESIST_CONSEQUENCE"
  | "SET_POSITION_EFFECT";

export type InterruptPattern =
  | "SINGLE_PLAYER"
  | "ALL_SIMULTANEOUS"
  | "ALL_SEQUENTIAL";

export interface InterruptRequest {
  id: string;
  type: InterruptType;
  prompt: string;
  characterId?: string;
  playerId?: string;
  context?: {
    skill?: string;
    difficulty?: number;
    options?: Array<{
      id: string;
      label: string;
      description?: string;
      disabled?: boolean;
    }>;
    actions?: string[];
    defaultAnswer?: boolean;
    timeoutMs?: number;
  };
  timestamp: number;
}

export interface InterruptResponse {
  interruptId: string;
  response: unknown;
  responderId?: string;
  timedOut?: boolean;
  cancelled?: boolean;
}

export interface PlayerInfo {
  id: string;
  name: string;
  controlType: "human" | "ai";
  characterId?: string;
  aiPersona?: {
    playstyle?: "tactical" | "roleplay" | "cautious" | "reckless";
    talkativeness?: number;
    personalityNotes?: string;
  };
}

// ============================================================================
// Pattern Configuration
// ============================================================================

/**
 * Maps each interrupt type to its routing pattern
 */
export const INTERRUPT_PATTERNS: Record<InterruptType, InterruptPattern> = {
  PROPOSE_ACTION: "SINGLE_PLAYER",
  CHOOSE_COMBAT_ACTION: "SINGLE_PLAYER",
  ROLL_TEST: "SINGLE_PLAYER",
  CONFIRMATION: "SINGLE_PLAYER",
  SELECTION: "SINGLE_PLAYER",
  FREE_TEXT: "SINGLE_PLAYER",
  PUSH_ROLL: "SINGLE_PLAYER",
  RESIST_CONSEQUENCE: "SINGLE_PLAYER",
  SET_POSITION_EFFECT: "ALL_SIMULTANEOUS",
};

/**
 * Default timeout durations
 */
export const TIMEOUT_DEFAULTS = {
  human: 30_000,
  ai: 5_000,
} as const;

// ============================================================================
// Default Responses
// ============================================================================

/**
 * Generate a default response for when a player times out or doesn't respond.
 * These are conservative, safe defaults.
 */
export function getDefaultResponse(
  type: InterruptType,
  context?: InterruptRequest["context"]
): unknown {
  switch (type) {
    case "PROPOSE_ACTION":
      return { action: "wait and observe" };

    case "CHOOSE_COMBAT_ACTION":
      return { action: context?.actions?.[0] ?? "defend" };

    case "ROLL_TEST":
      // Auto-accept rolls (no reason to decline)
      return { accept: true };

    case "CONFIRMATION":
      // Default to the provided default, or false (safer)
      return { confirmed: context?.defaultAnswer ?? false };

    case "SELECTION":
      // Pick first non-disabled option, or null
      return {
        selectedId:
          context?.options?.find((o) => !o.disabled)?.id ?? null,
      };

    case "FREE_TEXT":
      return { text: "" };

    case "PUSH_ROLL":
      // Default: don't push (conservative)
      return { push: false };

    case "RESIST_CONSEQUENCE":
      // Default: don't resist (conservative)
      return { resist: false };

    case "SET_POSITION_EFFECT":
      // Accept GM's framing
      return { accepted: true };
  }
}

/**
 * Generate a narration snippet for a timeout default response
 */
export function getTimeoutNarration(
  characterName: string,
  type: InterruptType
): string {
  switch (type) {
    case "PROPOSE_ACTION":
      return `${characterName} hesitates, unsure what to do...`;
    case "CHOOSE_COMBAT_ACTION":
      return `${characterName} takes a defensive stance, buying time.`;
    case "PUSH_ROLL":
      return `${characterName} decides not to push their luck.`;
    case "RESIST_CONSEQUENCE":
      return `${characterName} accepts the consequence.`;
    case "CONFIRMATION":
      return `${characterName} remains silent...`;
    case "FREE_TEXT":
      return `${characterName} says nothing.`;
    case "ROLL_TEST":
      return `${characterName} steels themselves for the test.`;
    case "SELECTION":
      return `${characterName} goes with their first instinct.`;
    case "SET_POSITION_EFFECT":
      return `The framing stands as proposed.`;
  }
}

// ============================================================================
// AI Player Auto-Response
// ============================================================================

/**
 * Generate an AI player's auto-response based on their persona.
 * This is a quick, deterministic response for when a full LLM call
 * isn't needed (e.g., simple confirmations, roll acceptance).
 *
 * For complex decisions (PROPOSE_ACTION, FREE_TEXT), the caller should
 * use the AI player subagent instead.
 */
export function getAiAutoResponse(
  type: InterruptType,
  player: PlayerInfo,
  context?: InterruptRequest["context"]
): { response: unknown; needsSubagent: boolean } {
  const playstyle = player.aiPersona?.playstyle ?? "tactical";

  switch (type) {
    case "ROLL_TEST":
      // AI always accepts rolls
      return { response: { accept: true }, needsSubagent: false };

    case "CONFIRMATION":
      // Simple yes/no based on playstyle
      return {
        response: { confirmed: playstyle !== "cautious" },
        needsSubagent: false,
      };

    case "PUSH_ROLL":
      // Playstyle-driven push decision
      return {
        response: {
          push:
            playstyle === "reckless"
              ? true
              : playstyle === "tactical"
                ? true
                : playstyle === "cautious"
                  ? false
                  : Math.random() > 0.5,
        },
        needsSubagent: false,
      };

    case "RESIST_CONSEQUENCE":
      // Always resist severe, sometimes moderate
      return {
        response: {
          resist: playstyle === "cautious" || playstyle === "tactical",
        },
        needsSubagent: false,
      };

    case "SET_POSITION_EFFECT":
      // Accept framing (AI doesn't negotiate position)
      return { response: { accepted: true }, needsSubagent: false };

    case "SELECTION":
      // Pick first option for simple cases, subagent for complex
      if (context?.options && context.options.length <= 3) {
        const validOptions = context.options.filter((o) => !o.disabled);
        // Tactical picks the "best" (first), reckless picks randomly
        const idx =
          playstyle === "reckless"
            ? Math.floor(Math.random() * validOptions.length)
            : 0;
        return {
          response: { selectedId: validOptions[idx]?.id ?? null },
          needsSubagent: false,
        };
      }
      return { response: null, needsSubagent: true };

    case "CHOOSE_COMBAT_ACTION":
      // Combat decisions need the subagent for context-aware choices
      return { response: null, needsSubagent: true };

    case "PROPOSE_ACTION":
    case "FREE_TEXT":
      // Complex decisions always need the subagent
      return { response: null, needsSubagent: true };
  }
}

// ============================================================================
// Coordinator Logic
// ============================================================================

export interface CoordinateInterruptOptions {
  sessionId: string;
  interrupt: InterruptRequest;
  sessions: ISessionManager;
  eventBus: IEventBus;
}

/**
 * Determine the routing pattern for an interrupt
 */
export function getInterruptPattern(type: InterruptType): InterruptPattern {
  return INTERRUPT_PATTERNS[type];
}

/**
 * Resolve the target player(s) for an interrupt
 */
export async function resolveTargetPlayers(
  options: CoordinateInterruptOptions
): Promise<PlayerInfo[]> {
  const { sessionId, interrupt, sessions } = options;
  const session = await sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const players = session.players || {};
  const pattern = getInterruptPattern(interrupt.type);

  if (pattern === "ALL_SIMULTANEOUS" || pattern === "ALL_SEQUENTIAL") {
    // All active players
    return Object.values(players)
      .filter((p) => p.role === "pc")
      .map((p) => ({
        id: p.id,
        name: p.name,
        controlType: p.controlType,
        characterId: p.characterId,
        aiPersona: p.aiPersona,
      }));
  }

  // SINGLE_PLAYER: resolve from interrupt data
  if (interrupt.playerId) {
    const player = players[interrupt.playerId];
    if (player) {
      return [
        {
          id: player.id,
          name: player.name,
          controlType: player.controlType,
          characterId: player.characterId,
          aiPersona: player.aiPersona,
        },
      ];
    }
  }

  // Try resolving from characterId
  if (interrupt.characterId) {
    const player = Object.values(players).find(
      (p) => p.characterId === interrupt.characterId
    );
    if (player) {
      return [
        {
          id: player.id,
          name: player.name,
          controlType: player.controlType,
          characterId: player.characterId,
          aiPersona: player.aiPersona,
        },
      ];
    }
  }

  // Fallback: no specific target found
  return [];
}

/**
 * Check if a player's interrupt can be auto-resolved without UI
 */
export function canAutoResolve(
  player: PlayerInfo,
  type: InterruptType
): boolean {
  if (player.controlType !== "ai") return false;
  const { needsSubagent } = getAiAutoResponse(type, player);
  return !needsSubagent;
}
