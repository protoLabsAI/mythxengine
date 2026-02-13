/**
 * Event Emitter Helpers
 *
 * Convenience functions for emitting standard events to the EventBus.
 */

import { randomUUID } from "crypto";
import type { IEventBus, BusEvent } from "@rpg-mcp/types";
import { GameChannels, EventTypes } from "./channels.js";

/**
 * Create a standard BusEvent
 */
export function createEvent<T>(
  type: string,
  channel: string,
  payload: T,
  options?: {
    sessionId?: string;
    sourceType?: "tool" | "agent" | "engine" | "system";
    sourceId?: string;
  }
): BusEvent<T> {
  return {
    id: randomUUID(),
    type,
    channel,
    timestamp: Date.now(),
    sessionId: options?.sessionId,
    payload,
    source: options?.sourceType
      ? {
          type: options.sourceType,
          id: options.sourceId || "unknown",
        }
      : undefined,
  };
}

/**
 * Emit a dice roll event
 */
export function emitDiceRolled(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    expression: string;
    rolls: number[];
    total: number;
    critical?: "success" | "failure";
  },
  toolId = "roll_dice"
): void {
  const channel = GameChannels.dice(sessionId);
  const event = createEvent(EventTypes.DICE_ROLLED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a test resolved event
 */
export function emitTestResolved(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    characterId: string;
    characterName: string;
    skill?: string;
    ability: string;
    success: boolean;
    margin: number;
    roll: number;
    critical?: "success" | "failure";
  },
  toolId = "roll_test"
): void {
  const channel = GameChannels.dice(sessionId);
  const event = createEvent(EventTypes.TEST_RESOLVED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a custom test resolved event
 */
export function emitCustomTestResolved(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    characterId: string;
    characterName: string;
    testId: string;
    testName: string;
    success: boolean;
    critical: boolean;
    outcome: string;
    roll: number;
    target: number;
  },
  toolId = "roll_custom_test"
): void {
  const channel = GameChannels.dice(sessionId);
  const event = createEvent(EventTypes.CUSTOM_TEST_RESOLVED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a session updated event
 */
export function emitSessionUpdated(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    field: string;
    previousValue?: unknown;
    newValue?: unknown;
  },
  toolId: string
): void {
  const channel = GameChannels.state(sessionId);
  const event = createEvent(EventTypes.SESSION_UPDATED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a character updated event
 *
 * Includes a CharacterSnapshot so the frontend can replace state directly.
 */
export function emitCharacterUpdated(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    characterId: string;
    characterName: string;
    changes: Record<string, unknown>;
    character?: {
      id: string;
      name: string;
      hp: number;
      maxHp: number;
      conditions: string[];
      isPlayer: boolean;
      stress?: { current: number; max: number };
    };
  },
  toolId: string
): void {
  const channel = GameChannels.character(sessionId);
  const event = createEvent(EventTypes.CHARACTER_UPDATED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a combat event
 */
export function emitCombatEvent(
  eventBus: IEventBus,
  sessionId: string,
  type:
    | typeof EventTypes.COMBAT_STARTED
    | typeof EventTypes.COMBAT_ENDED
    | typeof EventTypes.TURN_ADVANCED
    | typeof EventTypes.DAMAGE_DEALT
    | typeof EventTypes.DAMAGE_TAKEN,
  payload: unknown,
  toolId: string
): void {
  const channel = GameChannels.combat(sessionId);
  const event = createEvent(type, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a GM tool event (clocks, leads, relationships)
 */
export function emitGMEvent(
  eventBus: IEventBus,
  sessionId: string,
  type: string,
  payload: unknown,
  toolId: string
): void {
  const channel = GameChannels.gm(sessionId);
  const event = createEvent(type, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit an inventory event
 */
export function emitInventoryEvent(
  eventBus: IEventBus,
  sessionId: string,
  type: string,
  payload: unknown,
  toolId: string
): void {
  const channel = GameChannels.inventory(sessionId);
  const event = createEvent(type, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit an image generation request to the SDXL service
 */
export function emitImageGenRequest(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    requestId: string;
    mode?: "txt2img" | "img2img";
    prompt: string;
    negativePrompt?: string;
    width?: number;
    height?: number;
    steps?: number;
    cfgScale?: number;
    seed?: number;
    quality?: "lightning" | "fast" | "standard" | "highest";
    worldPackId?: string;
    entityType?: string;
    entityId?: string;
    imageRole?: string;
    pixelCleanup?: boolean;
    pixelUpscale?: number;
  },
  toolId: string
): void {
  const channel = GameChannels.imageGenRequests();
  const event = createEvent("IMAGEGEN_REQUEST", channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit an image generation started event to the session state channel
 */
export function emitImageGenStarted(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    requestId: string;
    entityType?: string;
    entityId?: string;
    imageRole?: string;
    prompt: string;
  },
  toolId: string
): void {
  const channel = GameChannels.state(sessionId);
  const event = createEvent(
    EventTypes.IMAGE_GENERATION_STARTED,
    channel,
    payload,
    {
      sessionId,
      sourceType: "tool",
      sourceId: toolId,
    }
  );
  eventBus.publish(channel, event);
}

/**
 * Emit a stress changed event
 */
export function emitStressChanged(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    characterId: string;
    characterName: string;
    previousStress: number;
    newStress: number;
    maxStress: number;
    reason: "push" | "resist" | "flashback" | "recovery" | "other";
    cost?: number;
    recovered?: number;
  },
  toolId: string
): void {
  const channel = GameChannels.character(sessionId);
  const event = createEvent(EventTypes.STRESS_CHANGED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a stage changed event
 */
export function emitStageChanged(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    stage: string;
    content?: unknown;
    pushHistory?: boolean;
  },
  toolId = "set_stage"
): void {
  const channel = GameChannels.state(sessionId);
  const event = createEvent(EventTypes.STAGE_CHANGED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit an interrupt request event
 */
export function emitInterruptRequest(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    id: string;
    type: string;
    prompt: string;
    characterId?: string;
    playerId?: string;
    context?: {
      skill?: string;
      difficulty?: number;
      options?: Array<{ id: string; label: string; description?: string; disabled?: boolean }>;
      actions?: string[];
      defaultAnswer?: boolean;
      timeoutMs?: number;
    };
    timestamp: number;
  },
  toolId = "send_interrupt"
): void {
  const channel = GameChannels.interrupt(sessionId);
  const event = createEvent(EventTypes.INTERRUPT_REQUEST, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit an interrupt response event
 */
export function emitInterruptResponse(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    interruptId: string;
    response: unknown;
    timedOut?: boolean;
    cancelled?: boolean;
  },
  toolId = "send_interrupt"
): void {
  const channel = GameChannels.interrupt(sessionId);
  const event = createEvent(EventTypes.INTERRUPT_RESPONSE, channel, payload, {
    sessionId,
    sourceType: "agent",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}

/**
 * Emit a trauma gained event
 */
export function emitTraumaGained(
  eventBus: IEventBus,
  sessionId: string,
  payload: {
    characterId: string;
    characterName: string;
    trauma: string;
    totalTraumas: number;
    triggerReason: "push" | "resist" | "flashback" | "manual";
  },
  toolId: string
): void {
  const channel = GameChannels.character(sessionId);
  const event = createEvent(EventTypes.TRAUMA_GAINED, channel, payload, {
    sessionId,
    sourceType: "tool",
    sourceId: toolId,
  });
  eventBus.publish(channel, event);
}
