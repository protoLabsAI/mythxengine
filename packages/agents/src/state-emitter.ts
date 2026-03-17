/**
 * Agent State Emitter
 *
 * Replaces CopilotKit's copilotkitEmitState with EventBus-based state emission.
 * Publishes agent state changes to the WebSocket EventBus so the frontend
 * can receive real-time updates about agent activity and game state.
 */

import type { IEventBus, BusEvent } from "@rpg-mcp/types";
import { randomUUID } from "crypto";

// ============================================================================
// Types
// ============================================================================

/**
 * Payload for agent state emission events
 */
export interface AgentStatePayload {
  sessionId: string;
  worldPackId?: string | null;
  currentActivity: string | null;
  gameSnapshot?: unknown;
  initialized?: boolean;
}

// ============================================================================
// Constants
// ============================================================================

/** Event type for agent state changes */
export const AGENT_STATE_CHANGED = "AGENT_STATE_CHANGED" as const;

// ============================================================================
// Emitter
// ============================================================================

/**
 * Emit agent state to the WebSocket EventBus
 *
 * Publishes to `session:{sessionId}:agent` channel so the frontend
 * can subscribe to agent activity updates (loading, narrating, etc.).
 *
 * @param eventBus - The EventBus instance (WebSocket-backed in production)
 * @param sessionId - The session ID for channel scoping
 * @param state - The agent state payload to emit
 */
export function emitAgentState(
  eventBus: IEventBus,
  sessionId: string,
  state: AgentStatePayload
): void {
  const channel = `session:${sessionId}:agent`;
  const event: BusEvent<AgentStatePayload> = {
    id: randomUUID(),
    type: AGENT_STATE_CHANGED,
    channel,
    timestamp: Date.now(),
    sessionId,
    payload: state,
    source: {
      type: "agent",
      id: "rpg-state-graph",
    },
  };
  eventBus.publish(channel, event);
}

/**
 * No-op emitter for when no EventBus is available
 *
 * Used as a safe fallback so the graph still works without an eventBus.
 */
export function noopEmitAgentState(_sessionId: string, _state: AgentStatePayload): void {
  // Intentionally empty - no eventBus available
}
