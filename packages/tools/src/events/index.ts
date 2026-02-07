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
  emitStageChanged,
  emitImageGenRequest,
  emitImageGenStarted,
  emitInterruptRequest,
  emitInterruptResponse,
} from "./emitters.js";
