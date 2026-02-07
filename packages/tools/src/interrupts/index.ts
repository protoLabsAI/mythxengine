/**
 * Interrupts Module
 *
 * Tools for sending interrupt requests to players.
 */

export { sendInterruptTool } from "./send-interrupt.js";
export type {
  SendInterruptInput,
  SendInterruptOutput,
} from "./send-interrupt.js";

import { sendInterruptTool } from "./send-interrupt.js";

export const interruptTools = [sendInterruptTool];
