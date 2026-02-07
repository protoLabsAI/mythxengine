/**
 * Stage Tools Module
 *
 * Shared tool definitions for UI stage transitions.
 */

export {
  setStageTool,
  SetStageInputSchema,
} from "./set-stage.js";
export type {
  SetStageInput,
  SetStageOutput,
} from "./set-stage.js";

// Export all stage tools as an array
import { setStageTool } from "./set-stage.js";

export const stageTools = [
  setStageTool,
];
