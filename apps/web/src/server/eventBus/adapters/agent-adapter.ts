/**
 * Agent Adapter
 *
 * Bridges the event bus to LangGraph agents.
 * Handles:
 * - Agent lifecycle events (thinking, action, narration)
 * - Interrupt requests and responses
 * - Action queue management
 */

import type { EventBusProvider, BusEvent } from "../types";
import type { EventBusAdapter, AdapterContext } from "./types";

/**
 * Action queue entry
 */
export interface QueuedAction {
  id: string;
  sessionId: string;
  actorId?: string;
  action: string;
  payload: unknown;
  timestamp: number;
  status: "pending" | "processing" | "completed" | "rejected";
}

/**
 * Player action payload structure
 */
interface PlayerActionPayload {
  action?: string;
  actorId?: string;
  data?: unknown;
}

export interface AgentAdapterConfig {
  /** Callback when agent should process an action */
  onActionQueued?: (action: QueuedAction) => void | Promise<void>;
  /** Callback when interrupt is requested */
  onInterruptRequest?: (
    sessionId: string,
    interrupt: { type: string; data: unknown }
  ) => void | Promise<void>;
  /** Max action queue size per session (default: 100) */
  maxQueueSize?: number;
}

export function createAgentAdapter(config: AgentAdapterConfig = {}): EventBusAdapter {
  const { onActionQueued, onInterruptRequest, maxQueueSize = 100 } = config;

  const unsubscribers: Array<() => void> = [];
  let isSetup = false;
  let context: AdapterContext | null = null;

  // Action queues per session
  const actionQueues = new Map<string, QueuedAction[]>();

  /**
   * Get or create action queue for a session
   */
  function getQueue(sessionId: string): QueuedAction[] {
    let queue = actionQueues.get(sessionId);
    if (!queue) {
      queue = [];
      actionQueues.set(sessionId, queue);
    }
    return queue;
  }

  /**
   * Queue an action for processing
   */
  async function queueAction(sessionId: string, event: BusEvent): Promise<void> {
    const queue = getQueue(sessionId);

    // Enforce max queue size
    if (queue.length >= maxQueueSize) {
      console.warn(`[Agent-Adapter] Action queue full for session ${sessionId}, rejecting`);

      // Publish rejection event
      if (context) {
        const channel = `session:${sessionId}:action`;
        context.publish(channel, {
          id: `action_rejected_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          type: "ACTION_REJECTED",
          channel,
          timestamp: Date.now(),
          source: { type: "system" },
          sessionId,
          payload: {
            reason: "queue_full",
            originalEventId: event.id,
          },
        });
      }
      return;
    }

    const payload: PlayerActionPayload = event.payload as PlayerActionPayload;

    const queuedAction: QueuedAction = {
      id: event.id,
      sessionId,
      actorId: payload.actorId ?? (event.source as { actorId?: string })?.actorId,
      action: payload.action ?? event.type,
      payload: payload.data ?? payload,
      timestamp: event.timestamp,
      status: "pending",
    };

    queue.push(queuedAction);
    console.log(`[Agent-Adapter] Queued action for session ${sessionId}: ${queuedAction.action}`);

    // Notify callback if provided
    if (onActionQueued) {
      try {
        await onActionQueued(queuedAction);
      } catch (error) {
        console.error("[Agent-Adapter] onActionQueued callback error:", error);
      }
    }

    // Publish queued event
    if (context) {
      const channel = `session:${sessionId}:action`;
      context.publish(channel, {
        id: `action_queued_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: "ACTION_QUEUED",
        channel,
        timestamp: Date.now(),
        source: { type: "system" },
        sessionId,
        payload: {
          actionId: queuedAction.id,
          action: queuedAction.action,
          actorId: queuedAction.actorId,
          position: queue.length,
        },
      });
    }
  }

  /**
   * Handle interrupt request
   */
  async function handleInterrupt(sessionId: string, event: BusEvent): Promise<void> {
    const payload = event.payload as {
      type?: string;
      data?: unknown;
    };

    console.log(`[Agent-Adapter] Interrupt request for session ${sessionId}: ${payload.type}`);

    if (onInterruptRequest) {
      try {
        await onInterruptRequest(sessionId, {
          type: payload.type ?? "unknown",
          data: payload.data ?? payload,
        });
      } catch (error) {
        console.error("[Agent-Adapter] onInterruptRequest callback error:", error);
      }
    }
  }

  return {
    name: "agent",

    setup(bus: EventBusProvider, ctx: AdapterContext): void {
      if (isSetup) {
        console.warn("[Agent-Adapter] Already set up");
        return;
      }

      context = ctx;

      // Subscribe to player actions
      const unsubAction = bus.psubscribe("session:*:action", async (channel, event) => {
        if (event.type === "PLAYER_ACTION") {
          const sessionId = channel.split(":")[1];
          await queueAction(sessionId, event);
        }
      });
      unsubscribers.push(unsubAction);

      // Subscribe to interrupt requests
      const unsubInterrupt = bus.psubscribe("session:*:interrupt", async (channel, event) => {
        if (event.type === "INTERRUPT_REQUEST") {
          const sessionId = channel.split(":")[1];
          await handleInterrupt(sessionId, event);
        }
      });
      unsubscribers.push(unsubInterrupt);

      isSetup = true;
      console.log("[Agent-Adapter] Set up with action queue support");
    },

    teardown(): void {
      for (const unsub of unsubscribers) {
        try {
          unsub();
        } catch {
          // Ignore errors during cleanup
        }
      }
      unsubscribers.length = 0;
      actionQueues.clear();
      context = null;
      isSetup = false;
      console.log("[Agent-Adapter] Torn down");
    },

    isHealthy(): boolean {
      return isSetup;
    },
  };
}

/**
 * Get pending actions for a session (for agent to process)
 *
 * @throws {Error} Not implemented - use adapter instance's internal queue
 */
export function getPendingActions(_sessionId: string): QueuedAction[] {
  throw new Error("getPendingActions not implemented. Use the adapter instance method instead.");
}
