/**
 * Events Module
 *
 * Channel naming conventions, event types, and emitter helpers.
 */

export { GameChannels, EventTypes } from "./channels.js";
export type { EventType } from "./channels.js";

export {
  createEvent,
  emitDiceRolled,
  emitTestResolved,
  emitSessionUpdated,
  emitCharacterUpdated,
  emitCombatEvent,
  emitGMEvent,
  emitInventoryEvent,
  emitImageGenRequest,
  emitImageGenStarted,
  // Training-corpus emitters — see docs/finetuning-data-pipeline.md
  emitChatTurnStarted,
  emitNarratorGenerated,
  emitSceneFramed,
  emitSessionEnded,
} from "./emitters.js";
